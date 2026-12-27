-- 1385 · Acceso: se pierde la respuesta de un guardado, otra persona cambia el dato y la primera repite con su misma clave.
-- Si lo suyo ya no está, choca, con quién y cuándo; si sigue, o si la otra persona solo sumó a la lista, contesta lo mismo.
-- En los dos casos, sin escribir y con la protección apagada o encendida. Las 23 funciones de Acceso que guardan con clave.
-- Dos hospitales: la vecina, con la misma clave, no ve ni toca nada, y nada de lo de aquí la toca a ella.
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_colegiada_y_proveedores.sql
insert into auth.users (id, is_anonymous) values (pg_temp.k('c-luz'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('luz'), pg_temp.k('ua'), pg_temp.k('sa'), 'jefe', 'Luz Ficticia', pg_temp.k('c-luz'));

create function pg_temp.g(variadic n text[]) returns uuid[] language sql as $$
  select array_agg(pg_temp.k('g-a' || x) order by i) from unnest(n) with ordinality u(x, i) $$;
create function pg_temp.o(n uuid[]) returns jsonb language sql as $$ select jsonb_build_object('orden', n) $$;
create function pg_temp.escritos() returns bigint language sql security definer as $$ select count(*) from auditoria.cambios $$;
-- Todo lo de un hospital que estas funciones pueden tocar.
create function pg_temp.huella(h text) returns text language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  t text;
  r text;
  v text := (select u::text from public.unidades u where u.id = pg_temp.k('u' || h));
begin
  foreach t in array array['public.personal', 'public.residentes', 'public.medicos_base', 'public.guardias',
    'public.guardia_rotaciones', 'public.guardia_asignaciones', 'public.asignaciones_semanales', 'public.suplencias_jefatura',
    'public.configuracion_servicio', 'public.colegiada_miembros', 'public.proveedores_miembros', 'public.moderadores_colegiada',
    'privado.telefonos_personal'] loop
    execute format('select string_agg(x::text, '';'' order by x::text) from %s x where x.servicio_id = %L', t, pg_temp.k('s' || h)) into r;
    v := concat_ws('|', v, r);
  end loop;
  return md5(v);
end $$;
create function pg_temp.haz(q text, clave uuid default null) returns text language plpgsql as $$
declare r text;
begin
  execute replace(q, ':c', coalesce(quote_literal(clave), 'null')) into r;
  return r;
end $$;

-- Lo de fábrica con los primeros n estudios de la lista corta marcados.
create function pg_temp.marcados(n integer) returns jsonb language sql as $$
  select f || jsonb_build_object('prequirurgicos', (select coalesce(jsonb_agg(x order by i), '[]')
      from jsonb_array_elements(f -> 'laboratorio') with ordinality l(x, i) where i <= n))
    from app.formatos_config_fabrica() f $$;

-- Quién guarda, qué había, lo suyo (con su clave), quién lo cambia después y qué hace. «choca»: la pista, o nulo si sigue.
-- «dato» y «ahora»: qué se enseña. «suma»: lo que la otra persona guardó antes que ella, sin que ella lo viera (1395).
create temp table casos (n serial, caso text, quien text, antes text, suyo text, otra text, cambia text, choca text, dato text, ahora text, suma text);
grant all on casos to public;
insert into casos (caso, quien, antes, suyo, otra, cambia, choca, dato, ahora) values
-- Datos.
('rotación', 'ana', null, $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), true, '2030-01-31', '{"rotacion": {"rotante": false, "fin": null}}', :c)$$,
 'beto', $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), false, null)$$, 'dato_cambio', 'rotacion', '{"fin": null, "rotante": false}'),
('rotación, sin lo visto', 'ana', null, $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), true, null, null, :c)$$,
 'beto', $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), true, '2030-01-31')$$, 'dato_cambio', 'rotacion', '{"fin": "2030-01-31", "rotante": true}'),
('rotación, si solo se veía la fecha', 'ana', null, $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), true, null, '{"rotacion": {"fin": null}}', :c)$$,
 'beto', $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), false, null)$$, null, null, null),
('rotación, otro dato', 'ana', null, $$select app.fn_cambiar_rotacion(pg_temp.k('res-a1'), true, null, null, :c)$$,
 'beto', $$select app.fn_editar_persona(pg_temp.k('res-a1'), 'grado', 'R3')$$, null, null, null),
('guardia del residente', 'ana', $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aA'))$$,
 $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aB'), null, jsonb_build_object('guardia', pg_temp.k('g-aA')), :c)$$,
 'beto', $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aC'))$$, 'dato_cambio', 'guardia', to_jsonb(pg_temp.k('g-aC'))::text),
('guardia del residente, regresada', 'ana', $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aA'))$$,
 $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aB'), null, jsonb_build_object('guardia', pg_temp.k('g-aA')), :c)$$,
 'beto', $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aA'))$$, 'dato_cambio', 'guardia', to_jsonb(pg_temp.k('g-aA'))::text),
('guardia del residente, que ya salió de la rotación', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aB'), null, null, :c)$$,
 'beto', $$select app.fn_guardia_activa(pg_temp.k('g-aB'), false)$$, null, null, null),
('arranque', 'ana', null, $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'C', 'B'), '{"rotacion": null}', :c)$$,
 'beto', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$, 'dato_cambio', 'rotacion', null),
('arranque, otro dato', 'ana', null, $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'C', 'B'), '{"rotacion": null}', :c)$$,
 'beto', $$select app.fn_guardia_renombrar(pg_temp.k('g-aA'), 'Azul')$$, null, null, null),
('guardias, primera vez', 'ana', null, $$select app.fn_guardias_iniciar('{a, B}', '{"guardias": []}', :c)$$,
 'beto', $$select app.fn_guardias_iniciar('{A, B, C}')$$, 'dato_cambio', 'guardias', '["A", "B", "C"]'),
('guardias, otro dato', 'ana', null, $$select app.fn_guardias_iniciar('{a, B}', '{"guardias": []}', :c)$$,
 'beto', $$select app.fn_asignar_guardia(pg_temp.k('res-a1'), pg_temp.k('g-aB'))$$, null, null, null),
('nombre de la guardia', 'ana', null, $$select app.fn_guardia_renombrar(pg_temp.k('g-aA'), ' Azul ', '{"nombre": "A"}', :c)$$,
 'beto', $$select app.fn_guardia_renombrar(pg_temp.k('g-aA'), 'Roja')$$, 'dato_cambio', 'nombre', '"Roja"'),
('nombre de la guardia, otra', 'ana', null, $$select app.fn_guardia_renombrar(pg_temp.k('g-aA'), ' Azul ', '{"nombre": "A"}', :c)$$,
 'beto', $$select app.fn_guardia_renombrar(pg_temp.k('g-aB'), 'Roja')$$, null, null, null),
('guardia activa', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_guardia_activa(pg_temp.k('g-aB'), false, '{"activa": true}', :c)$$,
 'beto', $$select app.fn_guardia_activa(pg_temp.k('g-aB'), true)$$, 'dato_cambio', 'activa', 'true'),
('guardia activa, otra', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_guardia_activa(pg_temp.k('g-aB'), false, '{"activa": true}', :c)$$,
 'beto', $$select app.fn_guardia_activa(pg_temp.k('g-aC'), false)$$, null, null, null),
('colegiada', 'mara', null, $$select app.fn_cambiar_datos_colegiada(pg_temp.k('eva'), 'Eva Uno', null, 'Cirugía', null, :c)$$,
 'ana', $$select app.fn_cambiar_datos_colegiada(pg_temp.k('eva'), null, null, '')$$, 'dato_cambio', 'servicio_origen', 'null'),
('colegiada, otro dato', 'mara', null, $$select app.fn_cambiar_datos_colegiada(pg_temp.k('eva'), 'Eva Uno', null, null, null, :c)$$,
 'ana', $$select app.fn_cambiar_datos_colegiada(pg_temp.k('eva'), null, 'colegiada_asistente', 'Otro')$$, null, null, null),
('proveedor, nombre', 'ana', null, $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), 'Luis Uno', 'Empresa Uno', null, null, :c)$$,
 'beto', $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), 'Luis Dos', null, null)$$, 'dato_cambio', 'nombre', '"Luis Dos"'),
('proveedor, empresa', 'ana', null, $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), 'Luis Uno', 'Empresa Uno', null, null, :c)$$,
 'beto', $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), null, 'Empresa Dos', null)$$, 'dato_cambio', 'empresa', '{"nombre": "Empresa Dos", "referencia": null}'),
('proveedor, otro dato', 'ana', null, $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), 'Luis Uno', 'Empresa Uno', null, null, :c)$$,
 'beto', $$select app.fn_cambiar_datos_proveedor(pg_temp.k('luis'), null, null, md5('liga')::uuid::text)$$, null, null, null),
('teléfono, tapado', 'mara', null, $$select app.fn_poner_telefono(pg_temp.k('eva'), '999 555 0301', null, :c)$$,
 'ana', $$select app.fn_poner_telefono(pg_temp.k('eva'), '9995550302')$$, 'dato_cambio', 'telefono', '"···· 0302"'),
('teléfono, quitado', 'ana', null, $$select app.fn_poner_telefono(pg_temp.k('res-a1'), '9995550301', '{"telefono": null}', :c)$$,
 'beto', $$select app.fn_poner_telefono(pg_temp.k('res-a1'), null)$$, 'dato_cambio', 'telefono', 'null'),
('teléfono, de otra persona', 'ana', null, $$select app.fn_poner_telefono(pg_temp.k('res-a1'), '9995550301', null, :c)$$,
 'beto', $$select app.fn_poner_telefono(pg_temp.k('res-a2'), '9995550302')$$, null, null, null),
('ficha', 'ana', null, $$select app.fn_editar_persona(pg_temp.k('caro'), 'turno', 'matutino', '{"turno": null}', :c)$$,
 'beto', $$select app.fn_editar_persona(pg_temp.k('caro'), 'turno', 'vespertino')$$, 'dato_cambio', 'turno', '"vespertino"'),
('ficha, Telegram tapado', 'ana', null, $$select app.fn_editar_persona(pg_temp.k('caro'), 'telegram_usuario', '@caro_uno', null, :c)$$,
 'beto', $$select app.fn_editar_persona(pg_temp.k('caro'), 'telegram_usuario', '@caro_2222')$$, 'dato_cambio', 'telegram_usuario', '"···· 2222"'),
('ficha, otro dato', 'ana', null, $$select app.fn_editar_persona(pg_temp.k('caro'), 'turno', 'matutino', '{"turno": null}', :c)$$,
 'beto', $$select app.fn_editar_persona(pg_temp.k('caro'), 'nombre_completo', 'Caro Corregida')$$, null, null, null),
('tipo de hospital', 'ana', null, $$select app.fn_elegir_tipo_hospital('hgz', '{"tipo": null, "espera": null}', :c)$$,
 'luz', $$select app.fn_elegir_tipo_hospital('hgr')$$, 'dato_cambio', 'tipo', '"hgr"'),
('tipo de hospital, con su espera', 'ana', null, $$select app.fn_elegir_tipo_hospital('hgz', '{"tipo": null, "espera": null}', :c, 9)$$,
 'beto', $$select app.fn_configurar_alerta_espera_cama(5)$$, 'dato_cambio', 'espera', '5'),
('tipo de hospital, sin pedir espera', 'ana', null, $$select app.fn_elegir_tipo_hospital('hgz', '{"tipo": null, "espera": null}', :c)$$,
 'beto', $$select app.fn_configurar_alerta_espera_cama(5)$$, null, null, null),
('tipo de hospital, el que ya estaba', 'ana', null, $$select app.fn_elegir_tipo_hospital(null, '{"tipo": null, "espera": null}', :c, 9)$$,
 'beto', $$select app.fn_configurar_alerta_espera_cama(5)$$, null, null, null),
-- Listas y orden: sumar no estorba.
('días', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', '{"dias": [1]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$, 'conflicto_version', null, null),
('días, el que quitó', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}', '{"dias": [1, 2]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$, 'conflicto_version', null, null),
('días, ninguno', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{}', '{"dias": [1]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{5}')$$, 'conflicto_version', null, null),
('días, sumar', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', '{"dias": [1]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3,5}')$$, null, null, null),
('días, de otra actividad', 'ana', null, $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', null, :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'consulta', '{2}')$$, null, null, null),
('rol', 'ana', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$,
 $$select app.fn_ordenar_rol(array[pg_temp.k('caro'), pg_temp.k('beto')], pg_temp.o(array[pg_temp.k('beto'), pg_temp.k('caro')]), :c)$$,
 'beto', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$, 'dato_cambio', 'orden',
 to_jsonb(array[pg_temp.k('beto'), pg_temp.k('caro')])::text),
('rol, a quien quitó', 'ana', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$,
 $$select app.fn_ordenar_rol(array[pg_temp.k('beto')], pg_temp.o(array[pg_temp.k('beto'), pg_temp.k('caro')]), :c)$$,
 'beto', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$, 'dato_cambio', 'orden', null),
('rol, sumar', 'ana', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$,
 $$select app.fn_ordenar_rol(array[pg_temp.k('caro'), pg_temp.k('beto')], pg_temp.o(array[pg_temp.k('beto'), pg_temp.k('caro')]), :c)$$,
 'beto', $$select app.fn_alta_medico_base('Dora Ficticia', '137600001', null, true)$$, null, null, null),
('orden de la rotación', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_ordenar_rotacion(pg_temp.g('A', 'C', 'B'), pg_temp.o(pg_temp.g('A', 'B', 'C')), :c)$$,
 'beto', $$select app.fn_ordenar_rotacion(pg_temp.g('A', 'B', 'C'))$$, 'dato_cambio', 'orden', null),
('orden de la rotación, sumar', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_ordenar_rotacion(pg_temp.g('A', 'C', 'B'), pg_temp.o(pg_temp.g('A', 'B', 'C')), :c)$$,
 'beto', $$select app.fn_guardia_crear('D')$$, null, null, null),
('orden de la rotación, sacar una', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$,
 $$select app.fn_ordenar_rotacion(pg_temp.g('A', 'C', 'B'), pg_temp.o(pg_temp.g('A', 'B', 'C')), :c)$$,
 'beto', $$select app.fn_guardia_activa(pg_temp.k('g-aA'), false)$$, null, null, null),
('identidad', 'ana', null, $$select app.fn_configurar_identidad('{"unidad": "Uno", "ciudad": "Ciudad A"}',
   '{"instituciones": [], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"unidad": "Dos", "ciudad": "Ciudad A"}')$$, 'dato_cambio', 'unidad', '"Dos"'),
('identidad, renglón quitado', 'ana', null, $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "Dos"]}',
   '{"instituciones": ["Uno"], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"instituciones": ["Uno"]}')$$, 'dato_cambio', 'instituciones', '["Uno"]'),
('identidad, renglones en otro orden', 'ana', $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "Dos"]}')$$,
 $$select app.fn_configurar_identidad('{"instituciones": ["Dos", "Uno"]}',
   '{"instituciones": ["Uno", "Dos"], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "Dos"]}')$$, 'dato_cambio', 'instituciones', '["Uno", "Dos"]'),
('identidad, sumar', 'ana', null, $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "Dos"]}',
   '{"instituciones": ["Uno"], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "Dos", "Tres"], "ciudad": "Ciudad L"}')$$, null, null, null),
('formatos, texto', 'ana', null, $$select app.fn_configurar_formatos(app.formatos_config_fabrica() || '{"riesgos": "De Ana"}', app.formatos_config_fabrica(), :c)$$,
 'beto', $$select app.fn_configurar_formatos('{"riesgos": "De Beto"}')$$, 'dato_cambio', 'riesgos', '"De Beto"'),
('formatos, estudio quitado', 'ana', null, $$select app.fn_configurar_formatos(jsonb_set(app.formatos_config_fabrica(), '{laboratorio}',
   (app.formatos_config_fabrica() -> 'laboratorio') || '["Estudio A"]'), app.formatos_config_fabrica(), :c)$$,
 'beto', $$select app.fn_configurar_formatos(null)$$, 'dato_cambio', 'laboratorio', (app.formatos_config_fabrica() -> 'laboratorio')::text),
('formatos, sumar', 'ana', null, $$select app.fn_configurar_formatos(jsonb_set(app.formatos_config_fabrica(), '{laboratorio}',
   (app.formatos_config_fabrica() -> 'laboratorio') || '["Estudio A"]'), app.formatos_config_fabrica(), :c)$$,
 'beto', $$select app.fn_configurar_formatos(jsonb_build_object('riesgos', 'De Beto', 'laboratorio',
   (app.formatos_config_fabrica() -> 'laboratorio') || '["Estudio A", "Estudio B"]'))$$, null, null, null),
-- Lo que se retira.
('guardia nueva', 'ana', $$select app.fn_fijar_rotacion(app.dia_de_guardia(now()), pg_temp.g('A', 'B', 'C'))$$, $$select app.fn_guardia_crear('Z', :c)$$,
 'beto', $$select app.fn_guardia_activa((select id from public.guardias where nombre = 'Z'), false)$$, 'conflicto_version', null, null),
('guardia nueva, con otro nombre', 'ana', null, $$select app.fn_guardia_crear('Z', :c)$$,
 'beto', $$select app.fn_guardia_renombrar((select id from public.guardias where nombre = 'Z'), 'Y')$$, null, null, null),
('suplencia', 'ana', null, $$select app.fn_nombrar_suplente(pg_temp.k('caro'), current_date + 10, current_date + 12, '{"suplencias": []}', :c)$$,
 'luz', $$select app.fn_anular_suplencia((select id from public.suplencias_jefatura where personal_id = pg_temp.k('caro')))$$, 'conflicto_version', null, null),
('suplencia, sumar otra', 'ana', null, $$select app.fn_nombrar_suplente(pg_temp.k('caro'), current_date + 10, current_date + 12, '{"suplencias": []}', :c)$$,
 'luz', $$select app.fn_nombrar_suplente(pg_temp.k('caro'), current_date + 20, current_date + 22)$$, null, null, null),
('alta de residente', 'ana', null, $$select app.fn_alta_residente('Nuevo Ficticio', 'R1', pg_temp.k('g-aA'), p_clave => :c)$$,
 'beto', $$select app.fn_baja_persona((select id from public.personal where nombre_completo = 'Nuevo Ficticio'))$$, 'conflicto_version', null, null),
('alta de residente, corregida', 'ana', null, $$select app.fn_alta_residente('Nuevo Ficticio', 'R1', pg_temp.k('g-aA'), p_clave => :c)$$,
 'beto', $$select app.fn_editar_persona((select id from public.personal where nombre_completo = 'Nuevo Ficticio'), 'grado', 'R2')$$, null, null, null),
('alta de médico', 'ana', null, $$select app.fn_alta_medico_base('Nuevo Ficticio', '137600002', p_clave => :c)$$,
 'beto', $$select app.fn_baja_persona((select id from public.personal where nombre_completo = 'Nuevo Ficticio'))$$, 'conflicto_version', null, null),
('alta de médico, corregida', 'ana', null, $$select app.fn_alta_medico_base('Nuevo Ficticio', '137600002', p_clave => :c)$$,
 'beto', $$select app.fn_editar_persona((select id from public.personal where nombre_completo = 'Nuevo Ficticio'), 'turno', 'matutino')$$, null, null, null),
('alta de moderador', 'mara', null, $$select app.fn_alta_moderador('Nuevo Moderador', :c)$$,
 'ana', $$select app.fn_quitar_moderador((pg_temp.fila('public.moderadores_colegiada',
   'x.personal_id = (select id from public.personal where nombre_completo = ''Nuevo Moderador'')') #>> '{0,id}')::uuid)$$, 'conflicto_version', null, null),
('alta de moderador, y otro más', 'mara', null, $$select app.fn_alta_moderador('Nuevo Moderador', :c)$$,
 'ana', $$select app.fn_alta_moderador('Otro Moderador')$$, null, null, null),
('baja', 'ana', null, $$select app.fn_baja_persona(pg_temp.k('res-a1'), :c)$$,
 'beto', $$select app.fn_reactivar_persona(pg_temp.k('res-a1'))$$, 'conflicto_version', null, null),
('baja, y la de otra persona', 'ana', null, $$select app.fn_baja_persona(pg_temp.k('res-a1'), :c)$$,
 'beto', $$select app.fn_baja_persona(pg_temp.k('res-a2'))$$, null, null, null),
('reactivar', 'ana', $$select app.fn_baja_persona(pg_temp.k('res-a1'))$$, $$select app.fn_reactivar_persona(pg_temp.k('res-a1'), null, :c)$$,
 'beto', $$select app.fn_baja_persona(pg_temp.k('res-a1'))$$, 'conflicto_version', null, null),
('reactivar, otro dato', 'ana', $$select app.fn_baja_persona(pg_temp.k('res-a1'))$$, $$select app.fn_reactivar_persona(pg_temp.k('res-a1'), null, :c)$$,
 'beto', $$select app.fn_editar_persona(pg_temp.k('res-a1'), 'grado', 'R4')$$, null, null, null);
insert into casos (caso, quien, antes, suma, suyo, otra, cambia, choca, dato, ahora) values
-- La dejó vacía, y lo que otra persona había sumado se quedó: no es un choque (1395). Lo es si regresa algo de lo que quitó.
('días, ninguno y queda el de otra persona', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,5}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{}', '{"dias": [1]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{}')$$, null, null, null),
('días, ninguno y regresa el que quitó', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,5}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{}', '{"dias": [1]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,5}')$$, 'conflicto_version', null, null),
('rol vacío y queda quien entró', 'ana', $$select app.fn_ordenar_rol(array[pg_temp.k('beto'), pg_temp.k('caro')])$$,
 $$select app.fn_alta_medico_base('Dora Ficticia', '139300001', null, true), app.fn_alta_medico_base('Eva Ficticia', '139300002', null, true)$$,
 $$select app.fn_ordenar_rol('{}', pg_temp.o(array[pg_temp.k('beto'), pg_temp.k('caro')]), :c)$$,
 'beto', $$select app.fn_baja_persona((select id from public.personal where nombre_completo = 'Eva Ficticia'))$$, null, null, null),
('identidad, sin renglones y queda el de otra persona', 'ana', $$select app.fn_configurar_identidad('{"instituciones": ["Uno"]}')$$,
 $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "De Luz"]}')$$,
 $$select app.fn_configurar_identidad('{"instituciones": []}', '{"instituciones": ["Uno"], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"instituciones": []}')$$, null, null, null),
('identidad, sin renglones y regresa el que quitó', 'ana', $$select app.fn_configurar_identidad('{"instituciones": ["Uno"]}')$$,
 $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "De Luz"]}')$$,
 $$select app.fn_configurar_identidad('{"instituciones": []}', '{"instituciones": ["Uno"], "unidad": null, "delegacion": null, "ciudad": null}', :c)$$,
 'luz', $$select app.fn_configurar_identidad('{"instituciones": ["Uno", "De Luz"]}')$$, 'dato_cambio', 'instituciones', '["Uno", "De Luz"]'),
('formatos, ninguno marcado y queda el de otra persona', 'ana', $$select app.fn_configurar_formatos(pg_temp.marcados(1))$$,
 $$select app.fn_configurar_formatos(pg_temp.marcados(2))$$,
 $$select app.fn_configurar_formatos(pg_temp.marcados(0), pg_temp.marcados(1), :c)$$,
 'beto', $$select app.fn_configurar_formatos(pg_temp.marcados(0))$$, null, null, null),
('formatos, ninguno marcado y regresa el que quitó', 'ana', $$select app.fn_configurar_formatos(pg_temp.marcados(1))$$,
 $$select app.fn_configurar_formatos(pg_temp.marcados(2))$$,
 $$select app.fn_configurar_formatos(pg_temp.marcados(0), pg_temp.marcados(1), :c)$$,
 'beto', $$select app.fn_configurar_formatos(pg_temp.marcados(2))$$, 'dato_cambio', 'prequirurgicos', (pg_temp.marcados(2) -> 'prequirurgicos')::text),
-- Mandó uno que otra persona ya había quitado: al repetir no choca con ella misma (1395). Si después quitan otro, sí.
('días, mandó uno que ya habían quitado', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2,3}', '{"dias": [1, 2]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'consulta', '{4}')$$, null, null, null),
('días, mandó uno que ya habían quitado y le quitan otro', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2,3}', '{"dias": [1, 2]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{2}')$$, 'conflicto_version', null, null),
-- De los días que mandó, uno que ya estaba y otra persona quitó: choca (1395).
('días, le quitan uno que ya estaba', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$, null,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}', '{"dias": [1, 2]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{4}')$$, 'conflicto_version', null, null),
-- Solo quedó el que otra persona había sumado, y luego lo cambió: choca, para no contestar un día que ya no está (1405).
('días, cambian el que otra persona sumó', 'ana', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{5}')$$,
 $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1}', '{"dias": [1, 2]}', :c)$$,
 'beto', $$select app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{7}')$$, 'conflicto_version', null, null),
-- «Quién» es quien cambió el nombre, no quien puso las guardias (1395).
('guardias, con otro nombre', 'ana', null, null, $$select app.fn_guardias_iniciar('{a, B}', '{"guardias": []}', :c)$$,
 'beto', $$select app.fn_guardia_renombrar(pg_temp.k('g-aA'), 'Roja')$$, 'dato_cambio', 'guardias', '["Roja", "B"]'),
('suplencia de quien ya está de baja', 'ana', null, null,
 $$select app.fn_nombrar_suplente(pg_temp.k('caro'), current_date + 10, current_date + 12, '{"suplencias": []}', :c)$$,
 'luz', $$select app.fn_baja_persona(pg_temp.k('caro'))$$, 'conflicto_version', null, null);
grant execute on all functions in schema pg_temp to public;

-- Están las 23, cada una con un caso que choca y otro en que lo suyo sigue.
do $$
declare f record;
begin
  for f in select substring(suyo from 'app\.(fn_\w+)') as nombre, bool_or(choca is not null) as si, bool_or(choca is null) as no
             from casos group by 1 loop
    assert f.si and f.no, f.nombre;
  end loop;
  assert (select count(distinct substring(suyo from 'app\.(fn_\w+)')) from casos) = 23;
end $$;

set local role authenticated;
do $$
declare
  x record;
  encendido boolean;
  c uuid; r text; f jsonb; n bigint; de_a text;
  de_b constant text := pg_temp.huella('b');
begin
  for x in select * from casos order by n loop
    foreach encendido in array array[false, true] loop
      begin
        perform pg_temp.proteger(encendido);
        c := gen_random_uuid();
        perform pg_temp.soy(x.quien);
        if x.antes is not null then
          perform pg_temp.haz(x.antes);
        end if;
        if x.suma is not null then
          perform pg_temp.soy(x.otra);
          perform pg_temp.haz(x.suma);
          perform pg_temp.soy(x.quien);
        end if;
        r := pg_temp.haz(x.suyo, c);
        -- Nadie más tocó nada.
        n := pg_temp.escritos();
        assert pg_temp.haz(x.suyo, c) is not distinct from r and pg_temp.escritos() = n, 'repetir sin que nadie cambie';
        perform pg_temp.soy(x.otra);
        perform pg_temp.haz(x.cambia);
        de_a := pg_temp.huella('a');
        perform pg_temp.soy(x.quien);
        n := pg_temp.escritos();
        if x.choca is null and x.suyo !~ 'identidad|formatos' then
          assert pg_temp.haz(x.suyo, c) is not distinct from r, 'lo suyo sigue: contesta lo mismo';
        else
          f := pg_temp.falla(replace(x.suyo, ':c', quote_literal(c)));
          assert f ->> 'pista' is not distinct from x.choca, f::text;
          if x.choca = 'dato_cambio' then
            assert f ->> 'codigo' = 'PT409' and jsonb_array_length(f #> '{detalle,datos}') = 1
               and f #>> '{detalle,datos,0,dato}' = x.dato and (x.ahora is null or f #> '{detalle,datos,0,ahora}' = x.ahora::jsonb), f::text;
            f := f #> '{detalle,datos,0}';
          else
            f := f -> 'detalle';
          end if;
          assert x.choca is null or f #>> '{por,nombre}' = case x.otra when 'beto' then 'Beto Ficticio' when 'luz' then 'Luz Ficticia'
            else 'Ana Ficticia' end and f #> '{por,tu}' = 'false' and f ->> 'en' is not null, f::text;
        end if;
        assert pg_temp.escritos() = n and pg_temp.huella('a') = de_a, 'repetir no escribe';
        assert pg_temp.huella('b') = de_b, 'la vecina, intacta';
        -- La vecina con la misma clave: lo de aquí no lo ve ni lo toca; si guarda algo, es suyo.
        perform pg_temp.soy('vera');
        f := pg_temp.falla(replace(x.suyo, ':c', quote_literal(c)));
        assert coalesce(f #> '{detalle,datos,0,por}', 'null') = 'null' and coalesce(f #> '{detalle,por}', 'null') = 'null', f::text;
        assert pg_temp.huella('a') = de_a, 'la vecina no toca nada de aquí';
        raise exception 'listo' using errcode = 'ZZ376';
      exception
        when sqlstate 'ZZ376' then null;
        when others then raise exception '% (%): %', x.caso, case when encendido then 'encendida' else 'apagada' end, sqlerrm;
      end;
    end loop;
  end loop;
end $$;

-- Una persona mueve la rotación y otra le cambia el nombre a una guardia: se enseñan los dos cambios, cada uno con quien lo
-- hizo, en el orden en que haya sido (1395).
do $$
declare
  c uuid; f jsonb; encendido boolean; antes_el_nombre boolean;
  de_ana constant text := $q$select app.fn_guardias_iniciar('{A, B, C}', '{"guardias": []}', %L)$q$;
begin
  foreach encendido in array array[false, true] loop
    foreach antes_el_nombre in array array[false, true] loop
      begin
        perform pg_temp.proteger(encendido);
        c := gen_random_uuid();
        perform pg_temp.soy('ana');
        perform pg_temp.haz(format(de_ana, c));
        if antes_el_nombre then
          perform pg_temp.soy('beto');
          perform app.fn_guardia_renombrar(pg_temp.k('g-aB'), 'Roja');
        end if;
        perform pg_temp.soy('luz');
        perform app.fn_ordenar_rotacion(pg_temp.g('A', 'C', 'B'));
        if not antes_el_nombre then
          perform pg_temp.soy('beto');
          perform app.fn_guardia_renombrar(pg_temp.k('g-aB'), 'Roja');
        end if;
        perform pg_temp.soy('ana');
        f := pg_temp.falla(format(de_ana, c));
        assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = 'dato_cambio' and jsonb_array_length(f #> '{detalle,datos}') = 2
           and f #>> '{detalle,datos,0,dato}' = 'guardias' and f #> '{detalle,datos,0,ahora}' = '["A", "C", "Roja"]'
           and f #>> '{detalle,datos,0,por,nombre}' = 'Luz Ficticia'
           and f #>> '{detalle,datos,1,dato}' = 'nombre' and f #>> '{detalle,datos,1,ahora}' = 'Roja'
           and f #>> '{detalle,datos,1,por,nombre}' = 'Beto Ficticio', f::text;
        raise exception 'listo' using errcode = 'ZZ376';
      exception when sqlstate 'ZZ376' then null;
      end;
    end loop;
  end loop;
end $$;

-- «Poner lo mío» lleva otra clave y guarda; y lo que otra persona ya había sumado cuando guardó no se le achaca a ella.
do $$
declare c constant uuid := gen_random_uuid();
begin
  perform pg_temp.proteger(true);
  perform pg_temp.soy('beto');
  perform app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,2}');
  perform pg_temp.soy('ana');
  perform app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', '{"dias": [1]}', c);
  perform pg_temp.soy('beto');
  perform app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', '{"dias": [1, 2, 3]}');
  perform pg_temp.soy('ana');
  assert app.fn_guardar_dias(pg_temp.k('caro'), 'quirofano', '{1,3}', '{"dias": [1]}', c) -> 'quedaron' = '[1, 2, 3]', 'el 2 era de Beto';
  perform pg_temp.soy('beto');
  perform app.fn_editar_persona(pg_temp.k('res-a1'), 'grado', 'R2');
  perform pg_temp.soy('ana');
  perform app.fn_editar_persona(pg_temp.k('res-a1'), 'grado', 'R3', '{"grado": "R2"}', gen_random_uuid());
  assert pg_temp.fila('public.residentes', format('x.personal_id = %L', pg_temp.k('res-a1'))) #>> '{0,grado}' = 'R3', 'pone lo suyo';
end $$;
reset role;

-- Son internas.
do $$
declare p regprocedure; r text;
begin
  foreach p in array array['app.repetido_se_retiro(boolean, text, uuid, text[])',
    'app.lista_como_quedo(text[], text[], text[], text[])']::regprocedure[] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(r, p, 'execute'), p || ' ' || r;
    end loop;
  end loop;
end $$;
rollback;
