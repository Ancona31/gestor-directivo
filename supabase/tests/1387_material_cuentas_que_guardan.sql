-- Qué cuentas guardan en Material, función por función (1341–1387). app.guardado_ambito dice de quién es el guardado, y la
-- llaman las piezas de protección aun con el interruptor apagado: si no reconoce una cuenta que sí tiene permiso, esa cuenta
-- deja de guardar. Aquí, cada cuenta × cada función:
--  1. Como llama la app de antes de la fase 1, apagado: qué guarda y qué pasa si otro guardó primero. Es el mismo resultado
--     que en develop sin la 1341: este tramo corre igual ahí (hasta la línea «-- Solo con la fase 1»).
--  2. Como llama la app de ahora, apagado: guarda lo mismo, y con la clave repetida contesta lo mismo sin guardar otra vez.
--  3. Encendido: guarda, repite, y con PT409 no pisa lo de otro (o lo suma, si la función solo agrega o quita).
--  4. Sin permiso: el mismo rechazo de siempre, con y sin protección, y nada cambia.
--  5. El hospital vecino, con permiso en el suyo: no toca nada de este ni ve nombres, y su interruptor no cuenta aquí.
-- Las sesiones se arman con las funciones de la app (boleto del PIN, enlace, desbloqueo del piso, alta de la colegiada).
-- Cada intento se deshace: todos parten de lo mismo. Todo inventado.
begin;
\ir lib/computadora_del_piso.sql
\ir lib/sin_pantalla.sql
set constraints all immediate;
set constraints public.datos_propios deferred;
set constraints public.avisar_cambio_proveedor deferred;

create function pg_temp.u(n text) returns uuid language sql immutable as $$ select md5('1387-' || n)::uuid $$;
create temp table k (nombre text primary key, id uuid);
create function pg_temp.k(n text) returns uuid language sql stable security definer as $$ select id from k where nombre = n $$;
create function pg_temp.hoy() returns date language sql stable security definer as $$ select app.hoy_del_servicio(pg_temp.u('sa')) $$;
-- La versión que tiene enfrente quien abre la pantalla.
create function pg_temp.v(tabla text, n text) returns integer language plpgsql stable security definer as $$
declare v integer;
begin
  execute format('select version from public.%I where id = $1', tabla) into v using pg_temp.k(n);
  return v;
end $$;
-- Entra con su cuenta (jefe, suplente, moderador) o con su equipo: el usuario de Auth y la sesión del token.
create function pg_temp.soy(cuenta text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when cuenta = 'nadie' then '' else pg_temp.u(cuenta)::text end, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', pg_temp.u('sesion-' || cuenta)), true)
$$;
create function pg_temp.entra(persona text, equipo text) returns void language sql security definer as $$
  select app.canjear_boleto(app.emitir_boleto(pg_temp.u('p-' || persona), 'pin', sha256(convert_to('1387-' || equipo, 'UTF8')),
                                              'Teléfono ' || equipo, null), pg_temp.u(equipo), true, sha256(convert_to('1387-' || equipo, 'UTF8')))
$$;

-- ── Personas y sesiones ─────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('ua'), 'Hospital de prueba A', 'America/Mexico_City'), (pg_temp.u('ub'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('sa'), pg_temp.u('ua'), 'Ortopedia A', 'ortopedia'), (pg_temp.u('sb'), pg_temp.u('ub'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 40, '{}' from public.servicios where id in (pg_temp.u('sa'), pg_temp.u('sb'));
insert into auth.users (id, is_anonymous) select pg_temp.u(x), false
  from unnest(array['jefa', 'jefe2', 'suplente', 'suplente_vencido', 'jefe_sin_2fa', 'moderador', 'medico_moderador', 'jefa_b']) x;
insert into auth.users (id, is_anonymous) select pg_temp.u(x), true
  from unnest(array['residente', 'residente2', 'medico', 'proveedor', 'proveedor2', 'proveedor_sin_empresa', 'colegiada_medico',
                    'colegiada_asistente', 'piso_desbloqueado', 'piso_bloqueado', 'equipo_compartido', 'equipo_sin_nombre', 'kiosko',
                    'quirofano', 'pantalla', 'residente_b', 'proveedor_b']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  select pg_temp.u('p-' || x.n), pg_temp.u('u' || x.h), pg_temp.u('s' || x.h), x.tipo::public.tipo_personal, x.nombre,
         case when x.cuenta then pg_temp.u(x.n) end
    from (values ('jefa', 'a', 'jefe', 'Jefa Ficticia', true), ('jefe2', 'a', 'jefe', 'Otro Jefe Ficticio', true),
                 ('suplente', 'a', 'medico_base', 'Suplente Ficticio', true),
                 ('suplente_vencido', 'a', 'medico_base', 'Vencido Ficticio', true),
                 ('jefe_sin_2fa', 'a', 'jefe', 'Sin Segundo Factor', true),
                 ('medico_moderador', 'a', 'medico_base', 'Médico Moderador', true),
                 ('residente', 'a', 'residente', 'Residente Ficticio', false), ('residente2', 'a', 'residente', 'Otro Residente Ficticio', false),
                 ('medico', 'a', 'medico_base', 'Médico Ficticio', false), ('proveedor', 'a', 'proveedor', 'Proveedor Ficticio', false),
                 ('proveedor2', 'a', 'proveedor', 'Otro Proveedor Ficticio', false),
                 ('proveedor_sin_empresa', 'a', 'proveedor', 'Proveedor Suelto', false),
                 ('jefa_b', 'b', 'jefe', 'Jefa Vecina', true), ('residente_b', 'b', 'residente', 'Residente Vecino', false),
                 ('proveedor_b', 'b', 'proveedor', 'Proveedor Vecino', false)) x (n, h, tipo, nombre, cuenta);
update public.personal set requiere_segundo_factor = true where id = pg_temp.u('p-jefe_sin_2fa');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select p.id, p.unidad_id, p.servicio_id, '1387' || lpad(row_number() over (order by p.id)::text, 4, '0')
    from public.personal p where p.unidad_id = pg_temp.u('ua') and p.tipo = 'medico_base';
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R2' from public.personal p where p.unidad_id in (pg_temp.u('ua'), pg_temp.u('ub')) and p.tipo = 'residente';
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
  select p.id, p.unidad_id, p.servicio_id, 'Primera Ficticia' from public.personal p
   where p.unidad_id in (pg_temp.u('ua'), pg_temp.u('ub')) and p.tipo = 'proveedor';
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
  (pg_temp.u('ua'), pg_temp.u('sa'), pg_temp.u('p-suplente'), pg_temp.hoy() - 1, pg_temp.hoy() + 5),
  (pg_temp.u('ua'), pg_temp.u('sa'), pg_temp.u('p-suplente_vencido'), pg_temp.hoy() - 9, pg_temp.hoy() - 2);

-- Con su PIN en su teléfono. La sesión del proveedor y la de la colegiada las cambia de ámbito la propia base.
select pg_temp.entra(x, x) from unnest(array['residente', 'residente2', 'medico', 'proveedor', 'proveedor2', 'proveedor_sin_empresa',
                                             'residente_b', 'proveedor_b']) x;
-- La computadora del piso (con y sin alguien adentro) y equipos sin persona (1460).
insert into privado.pines (personal_id, hash, actualizado_en)
  values (pg_temp.u('p-medico'), crypt('1234', gen_salt('bf', 4)), now());
do $$
declare piso text := app.crear_enlace_piso(pg_temp.u('sa')); x text;
begin
  perform app.canjear_enlace(piso, pg_temp.u('piso_desbloqueado'), 'Piso', null);
  perform app.canjear_enlace(piso, pg_temp.u('piso_bloqueado'), 'Piso', null);
  insert into privado.transicion_acceso (servicio_id, unidad_id) values (pg_temp.u('sa'), pg_temp.u('ua'))
    on conflict (servicio_id) do update set enlaces_hasta = null, plazo_desde = null;
  perform app.canjear_enlace(piso, pg_temp.u('equipo_compartido'), 'Compartido', null);
  perform app.canjear_enlace(piso, pg_temp.u('equipo_sin_nombre'), 'Compartido', null);
  foreach x in array array['kiosko', 'quirofano', 'pantalla'] loop
    perform pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('sa'), x::public.ambito_acceso), pg_temp.u(x), x, null);
  end loop;
end $$;

-- ── Lo que se guarda: un hospital con todo ──────────────────────────────────────────────────────
grant execute on all functions in schema pg_temp to public;
grant select, insert on k to authenticated;
set local role authenticated;
do $$
declare
  h date := pg_temp.hoy();
  r record;
begin
  perform pg_temp.soy('piso_desbloqueado');
  assert (app.fn_desbloquear_piso(pg_temp.u('p-medico'), null, '1234')).resultado = 'ok';
  perform pg_temp.soy('equipo_compartido');
  perform pg_temp.entrar_al_piso(pg_temp.u('p-residente'));

  perform pg_temp.soy('jefa');
  perform app.fn_estrenar_quirofano();
  -- La jefa del anfitrión modera la colegiada de fábrica; da de alta al moderador y nombra a un médico de base.
  insert into k values ('moderador', app.fn_alta_moderador('Moderador Ficticio'));
  perform app.fn_nombrar_moderador(pg_temp.u('p-medico_moderador'), pg_temp.u('sa'));
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre": "Primera Ficticia"}', jsonb_build_object(
    'numero', 'LP-UNO', 'anio', 2026, 'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre": "Grupo uno", "claves": ["060.725.1642", "060.899.0305"]}, {"nombre": "Grupo dos", "claves": []}, {"nombre": "Grupo tres", "claves": []}]');
  insert into k values ('empresa', r.empresa_id), ('contrato', r.contrato_id);
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre": "Segunda Ficticia"}', jsonb_build_object(
    'numero', 'LP-DOS', 'anio', 2026, 'vigente_desde', h - 100, 'vigente_hasta', h + 100),
    '[{"nombre": "Grupo cuatro", "claves": ["060.211.1718"]}]');
  insert into k values ('empresa2', r.empresa_id);
  -- Sin contrato vivo, para poder desactivarla.
  perform app.fn_activar_contrato_material(r.contrato_id, false, 1);
  insert into k values ('extension', app.fn_anotar_extension_contrato(pg_temp.k('contrato'), h + 101, 1000, null)),
    ('sistema', app.fn_guardar_sistema_material(null, 'Sistema ficticio', 'Cadera', null,
                  '[{"tipo": "pieza", "clave": "060.725.1642", "opcional": false}]', '{}', null)),
    ('juego', app.fn_guardar_juego_material(null, 'Juego ficticio', '{060.725.1642,060.899.0305}', null));
end $$;
reset role;
insert into k select x.n, g.id from (values ('g1', 'Grupo uno'), ('g2', 'Grupo dos'), ('g3', 'Grupo tres')) x (n, nombre)
  join public.contrato_grupos g on g.contrato_id = pg_temp.k('contrato') and g.nombre = x.nombre;
insert into k select 'fila', id from public.contrato_claves where contrato_id = pg_temp.k('contrato') and clave = '060.725.1642';
insert into k select 'quitada', id from public.contrato_claves where contrato_id = pg_temp.k('contrato') and clave = '060.899.0305';
-- El moderador estrena su cuenta; las dos personas de la colegiada entran con su PIN.
update public.personal set auth_user_id = pg_temp.u('moderador') where id = pg_temp.k('moderador');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.u('p-' || x), pg_temp.u('ua'), pg_temp.u('sa'), x::public.tipo_personal, 'Colegiada ' || x
    from unnest(array['colegiada_medico', 'colegiada_asistente']) x;
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select p.id, p.unidad_id, p.servicio_id, p.tipo, 'Urología' from public.personal p
   where p.unidad_id = pg_temp.u('ua') and p.tipo in ('colegiada_medico', 'colegiada_asistente');
select pg_temp.entra(x, x) from unnest(array['colegiada_medico', 'colegiada_asistente']) x;
update public.proveedores_miembros set referencia_externa = pg_temp.k('empresa')
 where personal_id in (pg_temp.u('p-proveedor'), pg_temp.u('p-proveedor2'));
set local role authenticated;

-- Un paciente sin contestar, otro con pedido y fecha en tres días, y una urgencia de hoy.
do $$
declare
  n text;
  v uuid;
begin
  foreach n in array array['sin_contestar', 'con_pedido'] loop
    perform pg_temp.soy('residente2');
    v := (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || n, 'urgencias', case n when 'con_pedido' then '9000000029' else '9000000011' end,
      '1M2000OR', 'T14.2', 'Fractura', p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}',
      p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
    insert into k values (n, v);
  end loop;
  insert into k values ('solicitud', (app.fn_pedir_material(null, v,
    '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642"}]}]') ->> 'solicitud_id')::uuid);
  perform app.fn_capturar_laboratorios(v, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = v and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(v, 'vpa', 'apto', pg_temp.hoy(), null, null, gen_random_uuid(), null);
  insert into k values ('urgencia', app.fn_solicitar_urgencia('{"nombre":"Urgencia Ficticia","edad":30,"sexo":"M"}',
    '{"motivo":"fractura_expuesta","diagnostico_cie10":"S82.2","diagnostico_texto":"Fractura expuesta de tibia","procedimiento_cie9":"79.36","procedimiento_texto":"RAFI de tibia","material":{"requiere":true,"texto":"Clavo de tibia"}}'::jsonb
      || jsonb_build_object('cirujano_id', pg_temp.u('p-medico')), gen_random_uuid()));
  perform pg_temp.soy('jefa');
  insert into k values ('sala', app.fn_guardar_sala(null, jsonb_build_object('nombre', 'Sala 1', 'turnos', '["matutino", "vespertino", "nocturno"]'::jsonb,
    'opera_fin_de_semana', true, 'fija', (select h.id from public.servicios_hospital h
      where h.unidad_id = pg_temp.u('ua') and h.servicio_argus_id = pg_temp.u('sa') and h.quitado_en is null)), null));
  perform pg_temp.programar_por_hora(null, v, pg_temp.k('sala'), ((pg_temp.hoy() + 3)::timestamp + interval '8 hours') at time zone 'America/Mexico_City', 60,
    p_procedimiento_cie9 => '79.36', p_procedimiento_texto => 'RAFI de prueba', p_diagnostico_cie10 => 'S82.2', p_diagnostico_texto => 'Fractura de prueba');
end $$;
reset role;
insert into k select 'pieza', id from public.solicitud_material_claves where solicitud_id = pg_temp.k('solicitud');
insert into k select 'opcion', id from public.solicitud_material_opciones where solicitud_id = pg_temp.k('solicitud') and anulada_en is null;

-- ── Cada función: quién puede, cómo se llama y qué deja ─────────────────────────────────────────
-- antes: la llamada sin lo visto ni la clave. ahora: la de la app, con {clave}. rival: lo que otra persona guarda primero, con
-- lo mismo enfrente. queda: lo que se lee después. Con el rival antes: tras_apagado y tras_encendido, el código («ok» si guarda).
create temp table casos (
  fn text primary key, papel text not null, antes text not null, ahora text, rival text, lee text not null, queda text not null,
  tras_apagado text, tras_encendido text, queda_encendido text);
insert into casos values
-- Quien captura en Piso y la jefatura.
('fn_contestar_material', 'captura', $q$app.fn_contestar_material(pg_temp.k('sin_contestar'), true)$q$,
  $q$app.fn_contestar_material(pg_temp.k('sin_contestar'), true, null, '{"requiere_material": null}', {clave})$q$,
  $q$app.fn_contestar_material(pg_temp.k('sin_contestar'), false)$q$,
  $q$select concat_ws('|', e.requiere_material, (select count(*) from public.pendientes p where p.estancia_id = e.id and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')) from public.estancias e where e.id = pg_temp.k('sin_contestar')$q$,
  't|1', 'ok', 'PT409:dato_cambio', null),
('fn_material_no_requiere', 'captura', $q$app.fn_material_no_requiere(pg_temp.k('sin_contestar'))$q$,
  $q$app.fn_material_no_requiere(pg_temp.k('sin_contestar'), '{"requiere_material": null}', {clave})$q$,
  $q$app.fn_contestar_material(pg_temp.k('sin_contestar'), true)$q$,
  $q$select concat_ws('|', e.requiere_material, (select count(*) from public.pendientes p where p.estancia_id = e.id and p.tipo = 'material_osteosintesis' and p.estado = 'abierto')) from public.estancias e where e.id = pg_temp.k('sin_contestar')$q$,
  'f|0', 'ok', 'PT409:dato_cambio', null),
('fn_pedir_material', 'captura', $q$app.fn_pedir_material(null, pg_temp.k('sin_contestar'), '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642"}]}]')$q$,
  $q$app.fn_pedir_material(null, pg_temp.k('sin_contestar'), '[{"renglones": [{"tipo": "pieza", "clave": "060.725.1642"}]}]', null, null, {clave}, '{"opciones": [], "observaciones": null, "confirmadas": []}')$q$,
  $q$app.fn_pedir_material(null, pg_temp.k('sin_contestar'), '[{"renglones": [{"tipo": "pieza", "clave": "060.899.0305"}]}]')$q$,
  $q$select string_agg(r.clave, ',') from public.solicitudes_material m join public.solicitud_material_opciones o on o.solicitud_id = m.id and o.anulada_en is null join public.solicitud_material_renglones r on r.opcion_id = o.id where m.estancia_id = pg_temp.k('sin_contestar') and m.anulada_en is null$q$,
  '060.725.1642', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_guardar_material_usado', 'captura', $q$app.fn_guardar_material_usado(pg_temp.k('urgencia'), '{"renglones": [{"clave": "060.046.0315", "cantidad": 2}]}')$q$,
  $q$app.fn_guardar_material_usado(pg_temp.k('urgencia'), '{"renglones": [{"clave": "060.046.0315", "cantidad": 2}]}', null, {clave}, '{"opcion": null, "no_se_uso": null}')$q$,
  $q$app.fn_guardar_material_usado(pg_temp.k('urgencia'), '{"renglones": [{"clave": "060.046.0315", "cantidad": 5}]}')$q$,
  $q$select string_agg(r.clave || '×' || r.cantidad, ',') from public.material_usado m join public.material_usado_renglones r on r.registro_id = m.id and r.anulado_en is null where m.cirugia_id = pg_temp.k('urgencia')$q$,
  '060.046.0315×2', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
-- El proveedor, de lo de su empresa.
('fn_responder_material', 'proveedor', $q$app.fn_responder_material(pg_temp.k('solicitud'), pg_temp.hoy() + 3, array[pg_temp.k('pieza')], '{}')$q$,
  $q$app.fn_responder_material(pg_temp.k('solicitud'), pg_temp.hoy() + 3, array[pg_temp.k('pieza')], '{}', null, jsonb_build_object(pg_temp.k('pieza')::text, 'pendiente', 'nota', null), {clave})$q$,
  $q$app.fn_responder_material(pg_temp.k('solicitud'), pg_temp.hoy() + 3, '{}', array[pg_temp.k('pieza')])$q$,
  $q$select estado::text from public.solicitud_material_claves where id = pg_temp.k('pieza')$q$, 'confirmada', 'ok', 'PT409:dato_cambio', null),
-- Solo la jefatura y su suplente.
('fn_marcar_opcion_material', 'jefatura', $q$app.fn_marcar_opcion_material(pg_temp.k('opcion'), 'confirmada', {version:solicitudes_material:solicitud})$q$,
  $q$app.fn_marcar_opcion_material(pg_temp.k('opcion'), 'confirmada', {version:solicitudes_material:solicitud}, jsonb_build_object(pg_temp.k('opcion')::text, null), {clave})$q$,
  $q$app.fn_marcar_opcion_material(pg_temp.k('opcion'), 'sin_existencia', {version:solicitudes_material:solicitud})$q$,
  $q$select coalesce(mano, 'nada') from public.solicitud_material_opciones where id = pg_temp.k('opcion')$q$, 'confirmada', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_agregar_contrato_material', 'jefatura', $q$app.fn_agregar_contrato_material(pg_temp.k('empresa'), null, jsonb_build_object('numero', 'LP-NUEVO', 'anio', 2026, 'vigente_desde', pg_temp.hoy() - 9, 'vigente_hasta', pg_temp.hoy() + 9), '[]')$q$,
  $q$app.fn_agregar_contrato_material(pg_temp.k('empresa'), null, jsonb_build_object('numero', 'LP-NUEVO', 'anio', 2026, 'vigente_desde', pg_temp.hoy() - 9, 'vigente_hasta', pg_temp.hoy() + 9), '[]', {clave})$q$,
  null, $q$select count(*)::text from public.contratos_material where servicio_id = pg_temp.u('sa') and numero = 'LP-NUEVO'$q$, '1', null, null, null),
('fn_agregar_grupos_contrato', 'jefatura', $q$app.fn_agregar_grupos_contrato(pg_temp.k('contrato'), '[{"nombre": "Grupo nuevo", "claves": []}]', {version:contratos_material:contrato})$q$,
  $q$app.fn_agregar_grupos_contrato(pg_temp.k('contrato'), '[{"nombre": "Grupo nuevo", "claves": []}]', {version:contratos_material:contrato}, {clave})$q$,
  $q$app.fn_agregar_grupos_contrato(pg_temp.k('contrato'), '[{"nombre": "Grupo del otro", "claves": []}]', {version:contratos_material:contrato})$q$,
  $q$select string_agg(nombre, ',' order by nombre) from public.contrato_grupos where contrato_id = pg_temp.k('contrato') and activo and nombre in ('Grupo nuevo', 'Grupo del otro')$q$,
  'Grupo nuevo', 'PT409:conflicto_version', 'ok', 'Grupo del otro,Grupo nuevo'),
('fn_anotar_extension_contrato', 'jefatura', $q$app.fn_anotar_extension_contrato(pg_temp.k('contrato'), pg_temp.hoy() + 101, 77, 'Nueva')$q$,
  $q$app.fn_anotar_extension_contrato(pg_temp.k('contrato'), pg_temp.hoy() + 101, 77, 'Nueva', {clave})$q$, null,
  $q$select count(*)::text from public.contrato_extensiones where contrato_id = pg_temp.k('contrato') and nota = 'Nueva'$q$, '1', null, null, null),
('fn_anular_extension_contrato', 'jefatura', $q$app.fn_anular_extension_contrato(pg_temp.k('extension'), {version:contrato_extensiones:extension})$q$, null,
  $q$app.fn_anular_extension_contrato(pg_temp.k('extension'), {version:contrato_extensiones:extension})$q$,
  $q$select activo::text from public.contrato_extensiones where id = pg_temp.k('extension')$q$, 'false', '42501:', 'ok', 'false'),
('fn_poner_precio_contrato', 'jefatura', $q$app.fn_poner_precio_contrato(pg_temp.k('fila'), 150, {version:contrato_claves:fila})$q$,
  $q$app.fn_poner_precio_contrato(pg_temp.k('fila'), 150, {version:contrato_claves:fila}, '{"precio": null}', {clave})$q$,
  $q$app.fn_poner_precio_contrato(pg_temp.k('fila'), 90, {version:contrato_claves:fila})$q$,
  $q$select precio_unitario::text from public.contrato_claves where id = pg_temp.k('fila')$q$, '150.00', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_guardar_empresa_proveedora', 'jefatura', $q$app.fn_guardar_empresa_proveedora(pg_temp.k('empresa'), 'Primera Ficticia', 'Mío', null, null, {version:empresas_proveedoras:empresa})$q$,
  $q$app.fn_guardar_empresa_proveedora(pg_temp.k('empresa'), 'Primera Ficticia', 'Mío', null, null, {version:empresas_proveedoras:empresa}, '{"nombre": "Primera Ficticia", "contacto": null, "telefono": null, "correo": null}', {clave})$q$,
  $q$app.fn_guardar_empresa_proveedora(pg_temp.k('empresa'), 'Primera Ficticia', 'Del otro', null, null, {version:empresas_proveedoras:empresa})$q$,
  $q$select contacto from public.empresas_proveedoras where id = pg_temp.k('empresa')$q$, 'Mío', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
-- Nueva en 1357: antes se llamaba directo a la de Acceso.
('fn_ligar_proveedor_material', 'jefatura', $q$app.fn_cambiar_datos_proveedor(pg_temp.u('p-proveedor_sin_empresa'), null, null, pg_temp.k('empresa')::text)$q$,
  $q$app.fn_ligar_proveedor_material(pg_temp.u('p-proveedor_sin_empresa'), pg_temp.k('empresa'), '{"empresa": null}', {clave})$q$,
  $q$app.fn_cambiar_datos_proveedor(pg_temp.u('p-proveedor_sin_empresa'), null, null, pg_temp.k('empresa2')::text)$q$,
  $q$select e.nombre from public.proveedores_miembros m join public.empresas_proveedoras e on e.id = m.referencia_externa where m.personal_id = pg_temp.u('p-proveedor_sin_empresa')$q$,
  'Primera Ficticia', 'ok', 'PT409:dato_cambio', null),
('fn_guardar_contrato_material', 'jefatura', $q$app.fn_guardar_contrato_material(pg_temp.k('contrato'), 'LP-UNO', 2026, pg_temp.hoy() - 100, pg_temp.hoy() + 100, 'Mía', null, null, {version:contratos_material:contrato})$q$,
  $q$app.fn_guardar_contrato_material(pg_temp.k('contrato'), 'LP-UNO', 2026, pg_temp.hoy() - 100, pg_temp.hoy() + 100, 'Mía', null, null, {version:contratos_material:contrato}, jsonb_build_object('numero', 'LP-UNO', 'anio', 2026, 'vigente_desde', pg_temp.hoy() - 100, 'vigente_hasta', pg_temp.hoy() + 100, 'partida', null, 'monto_minimo', null, 'monto_maximo', null), {clave})$q$,
  $q$app.fn_guardar_contrato_material(pg_temp.k('contrato'), 'LP-UNO', 2026, pg_temp.hoy() - 100, pg_temp.hoy() + 100, 'Del otro', null, null, {version:contratos_material:contrato})$q$,
  $q$select partida from public.contratos_material where id = pg_temp.k('contrato')$q$, 'Mía', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_mover_clave_contrato', 'jefatura', $q$app.fn_mover_clave_contrato(pg_temp.k('fila'), pg_temp.k('g2'), {version:contratos_material:contrato})$q$,
  $q$app.fn_mover_clave_contrato(pg_temp.k('fila'), pg_temp.k('g2'), {version:contratos_material:contrato}, jsonb_build_object('grupo', pg_temp.k('g1')), {clave})$q$,
  $q$app.fn_mover_clave_contrato(pg_temp.k('fila'), pg_temp.k('g3'), {version:contratos_material:contrato})$q$,
  $q$select g.nombre from public.contrato_claves c join public.contrato_grupos g on g.id = c.grupo_id where c.id = pg_temp.k('fila')$q$, 'Grupo dos', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_quitar_clave_contrato', 'jefatura', $q$app.fn_quitar_clave_contrato(pg_temp.k('fila'), {version:contratos_material:contrato})$q$, null,
  $q$app.fn_guardar_contrato_material(pg_temp.k('contrato'), 'LP-UNO', 2026, pg_temp.hoy() - 100, pg_temp.hoy() + 100, 'Del otro', null, null, {version:contratos_material:contrato})$q$,
  $q$select (pasa_en = pg_temp.hoy())::text from public.contrato_claves where id = pg_temp.k('fila')$q$, 'true', 'PT409:conflicto_version', 'ok', 'true'),
('fn_reponer_clave_contrato', 'jefatura', $q$app.fn_reponer_clave_contrato(pg_temp.k('quitada'), {version:contratos_material:contrato})$q$, null,
  $q$app.fn_guardar_contrato_material(pg_temp.k('contrato'), 'LP-UNO', 2026, pg_temp.hoy() - 100, pg_temp.hoy() + 100, 'Del otro', null, null, {version:contratos_material:contrato})$q$,
  $q$select coalesce(pasa_en::text, 'está') from public.contrato_claves where id = pg_temp.k('quitada')$q$, 'está', 'PT409:conflicto_version', 'ok', 'está'),
('fn_quitar_grupo_contrato', 'jefatura', $q$app.fn_quitar_grupo_contrato(pg_temp.k('g2'), {version:contratos_material:contrato})$q$,
  $q$app.fn_quitar_grupo_contrato(pg_temp.k('g2'), {version:contratos_material:contrato}, '{"claves": []}')$q$,
  $q$app.fn_mover_clave_contrato(pg_temp.k('fila'), pg_temp.k('g2'), {version:contratos_material:contrato})$q$,
  $q$select activo::text from public.contrato_grupos where id = pg_temp.k('g2')$q$, 'false', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_aplicar_excel_material', 'jefatura', $q$app.fn_aplicar_excel_material(pg_temp.k('contrato'), {version:contratos_material:contrato}, {clave}, {excel}, '{}')$q$,
  $q$app.fn_aplicar_excel_material(pg_temp.k('contrato'), {version:contratos_material:contrato}, {clave}, {excel}, '{}', '{"060.725.1642": null}')$q$,
  $q$app.fn_poner_precio_contrato(pg_temp.k('fila'), 90, {version:contrato_claves:fila})$q$,
  $q$select precio_unitario::text from public.contrato_claves where id = pg_temp.k('fila')$q$, '321.00', 'ok', 'PT409:dato_cambio', null),
('fn_guardar_sistema_material', 'jefatura', $q$app.fn_guardar_sistema_material(pg_temp.k('sistema'), 'Sistema ficticio', 'Cadera', 'Mío', '[{"tipo": "pieza", "clave": "060.725.1642", "opcional": false}]', '{}', {version:sistemas_material:sistema})$q$,
  $q$app.fn_guardar_sistema_material(pg_temp.k('sistema'), 'Sistema ficticio', 'Cadera', 'Mío', '[{"tipo": "pieza", "clave": "060.725.1642", "opcional": false}]', '{}', {version:sistemas_material:sistema}, '{"nombre": "Sistema ficticio", "region": "Cadera", "para": null, "cie9": [], "renglones": [{"tipo": "pieza", "clave": "060.725.1642", "opcional": false}]}', {clave})$q$,
  $q$app.fn_guardar_sistema_material(pg_temp.k('sistema'), 'Sistema ficticio', 'Cadera', 'Del otro', '[{"tipo": "pieza", "clave": "060.725.1642", "opcional": false}]', '{}', {version:sistemas_material:sistema})$q$,
  $q$select para from public.sistemas_material where id = pg_temp.k('sistema')$q$, 'Mío', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_guardar_juego_material', 'jefatura', $q$app.fn_guardar_juego_material(pg_temp.k('juego'), 'Juego mío', '{060.725.1642,060.899.0305}', {version:juegos_material:juego})$q$,
  $q$app.fn_guardar_juego_material(pg_temp.k('juego'), 'Juego mío', '{060.725.1642,060.899.0305}', {version:juegos_material:juego}, '{"nombre": "Juego ficticio", "claves": ["060.725.1642", "060.899.0305"]}', {clave})$q$,
  $q$app.fn_guardar_juego_material(pg_temp.k('juego'), 'Juego del otro', '{060.725.1642,060.899.0305}', {version:juegos_material:juego})$q$,
  $q$select nombre from public.juegos_material where id = pg_temp.k('juego')$q$, 'Juego mío', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_editar_clave_material', 'jefatura', $q$app.fn_editar_clave_material('060.725.1642', 'Mío', null, false, 0)$q$,
  $q$app.fn_editar_clave_material('060.725.1642', 'Mío', null, false, 0, '{"nombre_corto": null, "otros_nombres": null, "oculta": false}', {clave})$q$,
  $q$app.fn_editar_clave_material('060.725.1642', 'Del otro', null, false, 0)$q$,
  $q$select nombre_corto from public.claves_material where servicio_id = pg_temp.u('sa') and clave = '060.725.1642'$q$, 'Mío', 'PT409:conflicto_version', 'PT409:dato_cambio', null),
('fn_marcar_equivalencia', 'jefatura', $q$app.fn_marcar_equivalencia('060.725.1642', '060.899.0305', 'misma')$q$,
  $q$app.fn_marcar_equivalencia('060.725.1642', '060.899.0305', 'misma', '{"veredicto": null}', {clave})$q$,
  $q$app.fn_marcar_equivalencia('060.725.1642', '060.899.0305', 'distinta')$q$,
  $q$select veredicto from public.claves_equivalentes where servicio_id = pg_temp.u('sa') and clave_a = '060.725.1642' and clave_b = '060.899.0305'$q$, 'misma', 'ok', 'PT409:dato_cambio', null),
-- Solo agrega: si otra persona agregó la misma, se rechaza siempre (1485).
('fn_agregar_clave_propia', 'jefatura', $q$app.fn_agregar_clave_propia('ORT-1387', 'Arpón de rodilla con doble hilo')$q$,
  $q$app.fn_agregar_clave_propia('ORT-1387', 'Arpón de rodilla con doble hilo', '{}', {clave})$q$,
  null,
  $q$select string_agg(clave, ',') from public.claves_material_propias where servicio_id = pg_temp.u('sa')$q$, 'ORT-1387', null, null, null);
-- Activar o no: no lleva lo visto; si otro cambió algo más, encendido ya no estorba.
insert into casos
select x.fn, 'jefatura', format($q$app.%s(pg_temp.k('%s'), false, {version:%s:%s})$q$, x.fn, x.que, x.tabla, x.que), null, coalesce(x.rival, c.rival),
       format($q$select (%s)::text from public.%I where id = pg_temp.k('%s')$q$, x.apagado, x.tabla, x.que), 'true', 'PT409:conflicto_version', 'ok', 'true'
  from (values ('fn_activar_contrato_material', 'contrato', 'contratos_material', 'desactivado_en is not null', 'fn_guardar_contrato_material', null),
               ('fn_activar_empresa_proveedora', 'empresa2', 'empresas_proveedoras', 'not activo', 'fn_guardar_empresa_proveedora',
                $q$app.fn_guardar_empresa_proveedora(pg_temp.k('empresa2'), 'Segunda Ficticia', 'Del otro', null, null, {version:empresas_proveedoras:empresa2})$q$),
               ('fn_activar_sistema_material', 'sistema', 'sistemas_material', 'not activo', 'fn_guardar_sistema_material', null),
               ('fn_activar_juego_material', 'juego', 'juegos_material', 'not activo', 'fn_guardar_juego_material', null)) x (fn, que, tabla, apagado, edita, rival)
  join casos c on c.fn = x.edita;

-- Quién puede qué. Lo demás de esta lista no guarda nada de Material, y así tiene que seguir.
create temp table cuentas (cuenta text primary key, papeles text[] not null);
insert into cuentas values
  ('jefa', '{captura,jefatura}'),             -- con su cuenta; además modera la colegiada
  ('suplente', '{captura,jefatura}'),         -- médico de base con su cuenta, en sus fechas
  ('medico', '{captura}'), ('residente', '{captura}'),
  ('piso_desbloqueado', '{captura}'),         -- la computadora del piso con alguien adentro
  ('equipo_compartido', '{captura}'),         -- la computadora del piso, con otra persona
  ('proveedor', '{proveedor}'),
  ('proveedor_sin_empresa', '{}'), ('moderador', '{}'), ('medico_moderador', '{}'), ('colegiada_medico', '{}'), ('colegiada_asistente', '{}'),
  ('suplente_vencido', '{}'), ('jefe_sin_2fa', '{}'), ('piso_bloqueado', '{}'), ('equipo_sin_nombre', '{}'),
  ('kiosko', '{}'), ('quirofano', '{}'), ('pantalla', '{}'), ('nadie', '{}');

create function pg_temp.leer(consulta text) returns text language plpgsql stable security definer as $$
declare r text;
begin
  execute consulta into r;
  return coalesce(r, '-');
end $$;
-- La llamada con lo que la pantalla trae puesto: la versión que vio, su clave y el archivo.
create function pg_temp.lista(llamada text) returns text language plpgsql stable security definer as $$
declare m text[];
begin
  for m in select regexp_matches(llamada, '\{version:(\w+):(\w+)\}', 'g') loop
    llamada := replace(llamada, format('{version:%s:%s}', m[1], m[2]), pg_temp.v(m[1], m[2])::text);
  end loop;
  return replace(replace(llamada, '{clave}', quote_literal(gen_random_uuid()) || '::uuid'), '{excel}',
    $e$'{"nombre": "x.xlsx", "hoja": "Hoja", "fila_encabezado": 1, "acomodo": {}}', $e$ || quote_literal((
      select jsonb_build_array(jsonb_build_object('fila', 2, 'clave', n.clave, 'descripcion', n.descripcion, 'precio', 321, 'grupo', 'Grupo uno'))
        from public.claves_material_nacional n where n.clave = '060.725.1642')));
end $$;
-- Guarda como esa cuenta: «ok» y lo que contesta, o «código:pista» y el mensaje con su detalle. «repetido» solo dice que ya estaba.
create function pg_temp.guarda(cuenta text, llamada text, out como text, out dice text) language plpgsql as $$
declare c text; p text; m text; d text;
begin
  perform pg_temp.soy(cuenta);
  set local role authenticated;
  execute format('select to_jsonb(x)::text from %s x', llamada) into dice;
  como := 'ok';
  dice := regexp_replace(dice, '"repetido": (true|false)', '');
  reset role;
exception when others then
  get stacked diagnostics c = returned_sqlstate, p = pg_exception_hint, m = message_text, d = pg_exception_detail;
  como := c || ':' || p;
  dice := m || ' ' || d;
end $$;
grant execute on all functions in schema pg_temp to public;
create function pg_temp.rival(papel text) returns text language sql immutable as $$
  select case papel when 'captura' then 'residente2' when 'proveedor' then 'proveedor2' else 'jefe2' end
$$;

-- Todas las parejas. forma: la columna de la llamada. Junta todas las fallas antes de decirlas.
create function pg_temp.revisar(forma text, encendido boolean) returns text[] language plpgsql as $$
declare
  c casos;
  q cuentas;
  llamada text;
  otro text;
  antes text;
  r record;
  z record;
  t text;
  esperado text;
  fallas text[] := '{}';
  protegida boolean;
begin
  for c in select * from casos order by fn loop
    -- La que no lleva lo visto se llama igual que antes.
    llamada := pg_temp.lista(case forma when 'antes' then c.antes else coalesce(c.ahora, c.antes) end);
    otro := pg_temp.lista(c.rival);
    protegida := forma = 'ahora' and encendido;
    -- Lo que hay que tener listo: una clave que ya se quitó.
    for q in select * from cuentas order by cuenta loop
      begin
        if c.fn = 'fn_reponer_clave_contrato' then
          select * into r from pg_temp.guarda('jefe2', pg_temp.lista($q$app.fn_quitar_clave_contrato(pg_temp.k('quitada'), {version:contratos_material:contrato})$q$));
          assert r.como = 'ok', r::text;
          llamada := pg_temp.lista(c.antes);
          otro := pg_temp.lista(c.rival);
        end if;
        antes := pg_temp.leer(c.lee);
        select * into r from pg_temp.guarda(q.cuenta, llamada);
        t := pg_temp.leer(c.lee);
        if not c.papel = any (q.papeles) then
          if r.como not like '42501:%' or t <> antes then
            fallas := fallas || format('%s × %s, sin permiso: %s (%s) y queda %s', q.cuenta, c.fn, r.como, r.dice, t);
          end if;
        elsif r.como <> 'ok' or t <> c.queda then
          fallas := fallas || format('%s × %s, guarda: %s (%s) y queda %s', q.cuenta, c.fn, r.como, r.dice, t);
        elsif position('{clave}' in case forma when 'antes' then '' else coalesce(c.ahora, '') end) > 0 or protegida then
          -- Otra vez lo mismo, por mala señal: contesta lo mismo y no se guarda de nuevo. Sin clave, encendido basta con que ya esté así.
          select * into z from pg_temp.guarda(q.cuenta, llamada);
          if z.como <> 'ok' or pg_temp.leer(c.lee) <> t or z.dice is distinct from r.dice then
            fallas := fallas || format('%s × %s, repite: %s (%s; la primera, %s)', q.cuenta, c.fn, z.como, z.dice, r.dice);
          end if;
        end if;
        raise exception using errcode = 'ZZ001';
      exception when sqlstate 'ZZ001' then null;
      end;
      continue when c.rival is null or not c.papel = any (q.papeles);
      begin
        if c.fn = 'fn_reponer_clave_contrato' then
          perform pg_temp.guarda('jefe2', pg_temp.lista($q$app.fn_quitar_clave_contrato(pg_temp.k('quitada'), {version:contratos_material:contrato})$q$));
        end if;
        select * into r from pg_temp.guarda(pg_temp.rival(c.papel), otro);
        assert r.como = 'ok', c.fn || ' (rival): ' || r::text;
        antes := pg_temp.leer(c.lee);
        select * into r from pg_temp.guarda(q.cuenta, llamada);
        esperado := case when protegida then c.tras_encendido else c.tras_apagado end;
        t := pg_temp.leer(c.lee);
        if r.como <> esperado
           or t <> (case when esperado <> 'ok' then antes when protegida then c.queda_encendido else c.queda end)
           -- Se le dice quién fue.
           or esperado = 'PT409:dato_cambio' and r.dice not like '%"nombre": "Otro %' then
          fallas := fallas || format('%s × %s, tras otra persona: %s (%s) y queda %s', q.cuenta, c.fn, r.como, r.dice, t);
        end if;
        raise exception using errcode = 'ZZ001';
      exception when sqlstate 'ZZ001' then null;
      end;
    end loop;
  end loop;
  return fallas;
end $$;
create function pg_temp.exigir(titulo text, fallas text[]) returns void language plpgsql as $$
begin
  if cardinality(fallas) > 0 then
    raise exception E'%: % fallas\n%', titulo, cardinality(fallas), array_to_string(fallas[1:40], E'\n');
  end if;
end $$;

-- ── 1. Como antes de la fase 1 ──────────────────────────────────────────────────────────────────
do $$
begin
  assert (select count(*) from public.sesiones_dispositivo s where s.id in (pg_temp.u('proveedor'), pg_temp.u('proveedor2')) and s.ambito = 'proveedor') = 2;
  assert (select count(*) from public.sesiones_dispositivo s where s.id in (pg_temp.u('colegiada_medico'), pg_temp.u('colegiada_asistente')) and s.ambito = 'colegiada') = 2;
  perform pg_temp.soy('moderador');
  assert app.es_moderador() and not app.es_jefe();
  perform pg_temp.soy('medico_moderador');
  assert app.es_moderador() and not app.es_jefe();
  perform pg_temp.soy('jefa');
  assert app.es_moderador() and app.es_jefe();
end $$;
select app.proteger_guardados(pg_temp.u('sa'), 'material', false), app.proteger_guardados(pg_temp.u('sb'), 'material', true);
select pg_temp.exigir('Apagado, como llamaba la app de antes', pg_temp.revisar('antes', false));
-- Solo con la fase 1 (arriba de aquí, la prueba corre igual en develop sin la 1341).

-- Ninguna función de Material con protección se queda sin probar.
do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v from pg_proc p
   where p.pronamespace = 'app'::regnamespace and p.proname like 'fn\_%'
     and (p.prosrc ~ $q$guardados?_\w+\([^;]*'material'|lista_protegida\('material'|app\.material_(revisar|\w+_protegid[oa])\($q$
          or p.prosrc ~ 'guardado_repetido' and p.prosrc ~ 'exigir_jefatura_de_material')
     and not exists (select from casos c where c.fn = p.proname);
  assert v is null, 'Faltan: ' || v;
end $$;

-- ── 2. Apagado, como llama la app de ahora ──────────────────────────────────────────────────────
select pg_temp.exigir('Apagado, como llama la app de ahora', pg_temp.revisar('ahora', false));

-- ── 3. Encendido ────────────────────────────────────────────────────────────────────────────────
-- El vecino, apagado: el interruptor es de cada servicio.
select app.proteger_guardados(pg_temp.u('sa'), 'material', true), app.proteger_guardados(pg_temp.u('sb'), 'material', false);
select pg_temp.exigir('Encendido, como llama la app de ahora', pg_temp.revisar('ahora', true));

-- ── 4. El hospital vecino ───────────────────────────────────────────────────────────────────────
do $$
declare
  c casos;
  q text;
  v boolean;
  llamada text;
  antes text;
  r record;
  fallas text[] := '{}';
begin
  -- Con empresa, para que su proveedor llegue hasta la solicitud ajena.
  perform pg_temp.soy('jefa_b');
  select * into r from app.fn_agregar_contrato_material(null, '{"nombre": "Primera Ficticia"}', jsonb_build_object(
    'numero', 'LP-UNO', 'anio', 2026, 'vigente_desde', pg_temp.hoy() - 100, 'vigente_hasta', pg_temp.hoy() + 100),
    '[{"nombre": "Grupo uno", "claves": ["060.725.1642"]}]');
  update public.proveedores_miembros set referencia_externa = r.empresa_id where personal_id = pg_temp.u('p-proveedor_b');
  foreach v in array array[false, true] loop
    perform app.proteger_guardados(pg_temp.u('sa'), 'material', v), app.proteger_guardados(pg_temp.u('sb'), 'material', not v);
    for c in select * from casos order by fn loop
      foreach q in array array['jefa_b', 'residente_b', 'proveedor_b'] loop
        begin
          llamada := pg_temp.lista(coalesce(c.ahora, c.antes));
          -- Con la misma clave que ya se usó aquí: no le contesta lo de este hospital.
          if c.fn <> 'fn_reponer_clave_contrato' then
            perform pg_temp.guarda(case c.papel when 'proveedor' then 'proveedor' else 'jefa' end, llamada);
          end if;
          antes := pg_temp.leer(c.lee);
          select * into r from pg_temp.guarda(q, llamada);
          if pg_temp.leer(c.lee) <> antes or r.dice ~ 'Ficticio|Jefa Ficticia'
             -- Las tres que no nombran nada de este hospital se guardan en el suyo.
             or (r.como = 'ok') <> (q = 'jefa_b' and c.fn in ('fn_editar_clave_material', 'fn_marcar_equivalencia', 'fn_agregar_clave_propia'))
             or r.como !~ '^(ok|42501:|P0002:|22023:)' then
            fallas := fallas || format('%s × %s (%s): %s (%s)', q, c.fn, v, r.como, r.dice);
          end if;
          raise exception using errcode = 'ZZ001';
        exception when sqlstate 'ZZ001' then null;
        end;
      end loop;
    end loop;
  end loop;
  perform pg_temp.exigir('El hospital vecino', fallas);
end $$;

rollback;
