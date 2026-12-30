-- 1507 (pedido 141) · Una valoración de otra especialidad, abierta, quita «Listo para programar». Dos hospitales con horas
-- distintas, y todo se repite en los dos.
-- 1. La pide y deja de estar listo, con su motivo; contestarla, «Ya está», con su foto, cancelarla o anularla lo regresa, y
--    «Deshacer» la vuelve a pedir. 2. Dos servicios, dos motivos; el mismo dos veces, uno. 3. La que pidió la VPO cuenta, con
--    la VPO abierta y ya apta. 4. No cuentan la que se repite ni lo escrito a mano. 5. «Se opera aceptando el riesgo» pasa.
-- 6. «Sin protocolo completo» deja programar en Mi servicio, también con una pedida después. 7. Un programado no se mueve: se
--    cambia de fecha y se cierra su cirugía; el operado y el de manejo conservador, igual. 8. Los pacientes de antes y la vecina.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1507-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare h text; t text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint, t = message_text;
  return concat_ws('|', sqlstate, h, t);
end $$;
create temp table t (n text primary key, id uuid, dia date);
create function pg_temp.t(n text) returns uuid language sql as $$ select id from t where t.n = $1 $$;
create function pg_temp.anota(n text, id uuid) returns uuid language sql as $$ insert into t values (n, id) returning t.id $$;

-- Lo que se ve: el estado y, si no está listo, qué le falta. Sale del juez y coincide con la fila del Censo.
create function pg_temp.esta(e uuid) returns text language plpgsql as $$
declare
  x public.estancias;
  f jsonb;
  v text;
begin
  select * into x from public.estancias where id = e;
  f := app.censo_fila(x) -> 'protocolo';
  assert f -> 'motivos' = app.protocolo_juicio(x, app.semaforo_prequirurgico(x)) -> 'motivos', 'el Censo y el juez dicen lo mismo';
  assert x.estado = app.estado_derivado(x), 'nada desfasado';
  v := (select string_agg(m ->> 'texto', ' + ' order by o) from jsonb_array_elements(f -> 'motivos') with ordinality y (m, o)
         where m ->> 'clave' <> 'estado');
  if x.estado in ('recien_ingresado', 'listo_para_programar') then
    assert (x.estado = 'listo_para_programar') = (v is null), 'listo solo sin motivos: ' || x.estado || ' ' || coalesce(v, '-');
    -- «Programar cirugía» dice lo mismo.
    assert not exists (select from public.pendientes p where p.estancia_id = e and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
                          and (coalesce(p.datos ->> 'condicion', 'listo') = 'listo') <> (v is null)), '«Programar» dice otra cosa';
  end if;
  return x.estado || coalesce(': ' || v, '');
end $$;
create function pg_temp.pedir(e uuid, servicio text, otros jsonb default '{}') returns uuid language sql as $$
  select (app.fn_crear_pendiente(e, 'interconsulta', servicio, jsonb_build_object('servicio', servicio, 'ambito', 'dentro') || otros,
                                 gen_random_uuid())).id $$;
create function pg_temp.ingresar(h text, n int, cronicas text[] default '{}') returns uuid language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Ficticio ' || n,
    p_via_ingreso => 'urgencias', p_nss => '15070000' || lpad(n::text, 2, '0'), p_agregado => '1M1990OR', p_diagnostico_cie10 => 'S72.0',
    p_diagnostico_texto => 'Fractura ficticia', p_ingreso_en => now() - interval '1 day', p_comorbilidades => cronicas,
    p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true, p_lado => 'derecho',
    p_medico_tratante_id => pg_temp.k('p-base' || h)) ->> 'estancia_id')::uuid $$;
-- Un paciente con todo lo del protocolo.
create function pg_temp.completo(h text, n int) returns uuid language plpgsql as $$
declare e uuid := pg_temp.ingresar(h, n);
begin
  perform app.fn_capturar_laboratorios(e, 13, 12, 250000, 100, null, now() - interval '1 hour', 'prequirurgico', null, gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
    where p.estancia_id = e and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(e, 'vpa', 'apto', p_clave_idempotencia => gen_random_uuid());
  assert pg_temp.esta(e) = 'listo_para_programar', pg_temp.esta(e);
  return e;
end $$;
create function pg_temp.subir(v uuid) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
    select a.bucket, a.ruta, jsonb_build_object('size', a.bytes, 'mimetype', a.mime) from public.archivos a where a.id = v;
  select app.fn_confirmar_archivo(v, sha256(convert_to(v::text, 'UTF8'))) $$;
create function pg_temp.con_foto(e uuid, p uuid) returns uuid language plpgsql as $$
declare v uuid := (app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 50000, p_titulo => 'Hoja ficticia', p_paginas => 1,
                                           p_pendiente => p) ->> 'archivo_id')::uuid;
begin
  perform pg_temp.subir(v);
  return v;
end $$;

-- Que ya sea el día de la cirugía.
create function pg_temp.llega_el_dia(p uuid) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.programaciones_quirofano x
     set fecha = x.fecha - d.n, inicio = x.inicio - d.n * interval '1 day', fin = x.fin - d.n * interval '1 day'
    from (select y.id, y.fecha - app.hoy_de_la_unidad(y.unidad_id) + 1 as n from public.programaciones_quirofano y where y.id = p) d
   where x.id = d.id;
  set local session_replication_role = origin;
end $$;

create function pg_temp.sembrar(h text, zona text) returns void language plpgsql as $$
declare
  u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); v_sala uuid; v_dia date;
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1507 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'p1507-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values (s, u, 40);
  insert into auth.users (id, is_anonymous) values (pg_temp.k('jefe' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-jefe' || h), u, s, 'jefe', 'Jefa ' || h, pg_temp.k('jefe' || h)),
    (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-base' || h), u, s, '81507001');
  insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (u, s);
  perform pg_temp.soy('jefe' || h);
  perform app.fn_estrenar_quirofano();
  v_sala := app.fn_guardar_sala(null, '{"nombre": "Propia"}', null);
  perform app.fn_mesa_guardar_permitidos(v_sala, false, (select jsonb_build_array(z.id) from public.servicios_hospital z
                                          where z.unidad_id = u and z.servicio_argus_id = s));
  select min(d) into v_dia from (select app.lunes_de(app.hoy_de_la_unidad(u)) + 15 + 7 * g as d from generate_series(0, 5) g) z
   where not exists (select from app.festivos_de_unidad(u, z.d - 1, z.d + 1));
  insert into t values ('sala' || h, v_sala, v_dia);
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');
grant select, insert on t to authenticated;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare
  h text; e uuid; i uuid; i2 uuid; m uuid; r jsonb; q uuid; f text; v_sala uuid; v_dia date;
  falta constant text := 'recien_ingresado: Falta valoración de Cardiología';
  neumo constant text := 'recien_ingresado: Falta valoración de Neumología';
  listo constant text := 'listo_para_programar';
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.soy('jefe' || h);
    select id, dia into v_sala, v_dia from t where n = 'sala' || h;

    -- 1. Pedirla, y cada forma de cerrarla con su «Deshacer».
    e := pg_temp.anota('uno' || h, pg_temp.completo(h, 1));
    i := pg_temp.pedir(e, 'Cardiología');
    assert pg_temp.esta(e) = falta, pg_temp.esta(e);
    r := (select x from public.estancias y, jsonb_array_elements(app.protocolo_juicio(y, app.semaforo_prequirurgico(y)) -> 'motivos') x where y.id = e);
    assert r = jsonb_build_object('clave', 'falta_valoracion', 'nivel', 'amarillo', 'texto', 'Falta valoración de Cardiología', 'pendiente_id', i), r::text;
    f := pg_temp.falla(format('select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint)', e, v_sala, v_dia));
    assert f like 'P0001|protocolo|%Falta valoración de Cardiología', f;
    perform app.fn_resolver_pendiente(i, 'Ya está');
    assert pg_temp.esta(e) = listo, 'con «Ya está»: ' || pg_temp.esta(e);
    perform app.fn_deshacer_pendiente(i);
    assert pg_temp.esta(e) = falta, 'deshacer «Ya está»: ' || pg_temp.esta(e);
    i := (select p.id from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto');
    perform app.fn_cancelar_pendiente(i, 'Ya no hace falta');
    assert pg_temp.esta(e) = listo, 'cancelada: ' || pg_temp.esta(e);
    perform app.fn_deshacer_pendiente(i);
    assert pg_temp.esta(e) = falta, 'deshacer la cancelada: ' || pg_temp.esta(e);
    i := (select p.id from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto');
    r := app.fn_cerrar_con_fotos(i, array[pg_temp.con_foto(e, i)], null, gen_random_uuid());
    assert pg_temp.esta(e) = listo, 'con su foto: ' || pg_temp.esta(e);
    perform app.fn_deshacer_con_fotos(i);
    assert pg_temp.esta(e) = falta, 'deshacer la de la foto: ' || pg_temp.esta(e);
    perform app.fn_cancelar_pendiente((select p.id from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto'), 'Ya no hace falta');
    i := pg_temp.pedir(e, 'Cardiología');
    assert pg_temp.esta(e) = falta, pg_temp.esta(e);
    perform app.fn_anular_pendiente(i, 'paciente_equivocado');
    assert pg_temp.esta(e) = listo, 'anulada: ' || pg_temp.esta(e);

    -- 2. Dos servicios; el mismo dos veces; el escrito con su categoría dice el servicio, no la nota.
    i := pg_temp.pedir(e, 'Cardiología');
    i2 := pg_temp.pedir(e, 'Neumología', '{"ambito": "fuera"}');
    perform app.fn_crear_pendiente(e, 'interconsulta', 'Valorar la presión', '{"escrito": true, "servicio": "cardiología", "ambito": "dentro"}', gen_random_uuid());
    assert (select count(*) from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto') = 3;
    -- Nacieron a la vez (una sola transacción): el orden da igual.
    assert lower(pg_temp.esta(e)) in (lower(falta) || ' + falta valoración de neumología',
                                      'recien_ingresado: falta valoración de neumología + falta valoración de cardiología'),
      'una por servicio: ' || pg_temp.esta(e);
    perform app.fn_resolver_pendiente(i2);
    assert lower(pg_temp.esta(e)) = lower(falta), pg_temp.esta(e);
    perform app.fn_resolver_pendiente(i);
    assert pg_temp.esta(e) = 'recien_ingresado: Falta valoración de cardiología', 'queda la otra de Cardiología: ' || pg_temp.esta(e);

    -- 3. La que pidió la VPO: dos faltantes con la VPO abierta; sigue faltando con la VPO ya apta.
    e := pg_temp.anota('vpo' || h, pg_temp.completo(h, 2));
    m := (app.fn_crear_pendiente(e, 'vpo')).id;
    assert pg_temp.esta(e) = 'recien_ingresado: Falta valoración preoperatoria (VPO)', pg_temp.esta(e);
    perform app.fn_pendiente_solicitar(m);
    perform app.fn_valoracion_no_apta(m, 'EPOC', 'pasa_a_otro_servicio', 'Neumología');
    i := (select v.hijo_id from public.valoracion_pedidos v join public.pendientes p on p.id = v.hijo_id
           where v.madre_id = m and v.retirado_en is null and p.tipo = 'interconsulta');
    assert pg_temp.esta(e) = 'recien_ingresado: VPO: no apto · EPOC + Falta valoración de Neumología', pg_temp.esta(e);
    perform app.fn_capturar_valoracion(e, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid());
    assert pg_temp.esta(e) = neumo, 'la VPO ya apta no la salta: ' || pg_temp.esta(e);
    r := app.fn_contestar_interconsulta(i, 'sin_pendientes', 'Se puede operar', '[]', gen_random_uuid());
    assert pg_temp.esta(e) = listo, 'contestada: ' || pg_temp.esta(e);
    perform app.fn_deshacer_vuelta((select v.id from public.valoracion_vueltas v where v.nodo_id = i));
    assert pg_temp.esta(e) = neumo, 'deshacer lo que contestó: ' || pg_temp.esta(e);
    -- Pidió algo y vuelve: sigue abierta y sigue faltando.
    i := (select p.id from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto');
    perform app.fn_contestar_interconsulta(i, 'pidio_y_vuelve', null, '[{"que": "estudio", "texto": "Ecocardiograma"}]', gen_random_uuid());
    assert pg_temp.esta(e) = neumo, pg_temp.esta(e);

    -- 4. No cuentan la que se repite ni lo escrito a mano.
    e := pg_temp.completo(h, 3);
    perform app.fn_serie_crear(e, 'interconsulta', 'Medicina interna', '{"servicio": "Medicina interna", "ambito": "dentro"}');
    assert exists (select from public.pendientes p where p.estancia_id = e and p.tipo = 'interconsulta' and p.estado = 'abierto' and p.datos ? 'serie');
    perform app.fn_crear_pendiente(e, 'otro', 'Interconsulta a Hematología');
    assert pg_temp.esta(e) = listo, pg_temp.esta(e);

    -- 5. «Se opera aceptando el riesgo».
    e := pg_temp.completo(h, 4);
    m := (app.fn_crear_pendiente(e, 'vpo')).id;
    perform app.fn_pendiente_solicitar(m);
    perform app.fn_valoracion_no_apta(m, 'Riesgo alto', 'no_candidato');
    perform app.fn_decidir_no_candidato(m, 'se_opera_con_riesgo', 'La familia acepta');
    perform pg_temp.pedir(e, 'Cardiología');
    assert pg_temp.esta(e) = listo, 'con el riesgo aceptado: ' || pg_temp.esta(e);

    -- 6. «Sin protocolo completo»: la que ya estaba y la que se pide después.
    e := pg_temp.anota('marca' || h, pg_temp.completo(h, 5));
    i := pg_temp.pedir(e, 'Cardiología');
    r := app.fn_programar_sin_protocolo(e, 'indicacion', null, gen_random_uuid());
    assert r -> 'faltaba' @> '[{"clave": "falta_valoracion"}]' and pg_temp.esta(e) = listo, r::text;
    i2 := pg_temp.pedir(e, 'Neumología');
    assert pg_temp.esta(e) = listo, 'la pedida después no lo detiene: ' || pg_temp.esta(e);
    assert (select array_agg(x ->> 'texto' order by x ->> 'texto') from public.estancias y,
                   jsonb_array_elements(app.protocolo_juicio(y, app.semaforo_prequirurgico(y)) #> '{sin_protocolo_completo,faltan}') x where y.id = e)
           = '{Falta valoración de Cardiología,Falta valoración de Neumología}', 'y las dos se dicen';
    f := pg_temp.falla(format('select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint)', e, v_sala, v_dia));
    assert f like 'P0001|sin_protocolo|%', f;
    r := app.fn_ms_programar('estancia', e, v_sala, v_dia, 'matutino', 1::smallint, false, 60, p_sin_protocolo => true,
           p_codigos => '{"procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo ficticio"}');
    q := pg_temp.anota('q' || h, (r ->> 'programacion_id')::uuid);

    -- 7. Ya programado, ninguna lo mueve ni le estorba.
    assert (select estado from public.estancias where id = e) = 'programado';
    perform pg_temp.pedir(e, 'Endocrinología');
    assert pg_temp.esta(e) = 'programado', pg_temp.esta(e);
    perform app.fn_ms_mover(q, null, v_sala, v_dia + 1, 'matutino', 2::smallint, true);
    assert pg_temp.esta(e) = 'programado' and (select c.estado = 'programada' from public.cirugias c where c.estancia_id = e), pg_temp.esta(e);
    perform pg_temp.llega_el_dia(q);
    perform app.fn_cerrar_cirugia((select c.id from public.cirugias c where c.estancia_id = e),
      jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50, 'entrada', now() - interval '3 hours',
        'salida', now() - interval '1 hour', 'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb, 'destino', 'piso', 'sale', 'prealta',
        'cirujano_id', pg_temp.k('p-base' || h)));
    f := pg_temp.esta(e);
    assert f not like 'recien%' and f not like 'listo_para_prog%', 'operado: ' || f;
    perform pg_temp.pedir(e, 'Geriatría');
    assert pg_temp.esta(e) = f, 'operado, igual: ' || pg_temp.esta(e);
    e := pg_temp.ingresar(h, 6);
    perform app.fn_requiere_protocolo(e, false);
    f := pg_temp.esta(e);
    perform pg_temp.pedir(e, 'Cardiología');
    assert pg_temp.esta(e) = f and f like 'en_evolucion%', 'manejo conservador: ' || pg_temp.esta(e);
  end loop;
end $$;

-- 8. La vecina no ve ni toca la de al lado.
do $$
declare x public.estancias;
begin
  perform pg_temp.soy('jefeb');
  assert not exists (select from public.pendientes p where p.estancia_id = pg_temp.t('unoa')), 'no la ve';
  assert (select count(distinct servicio_id) from public.pendientes) = 1, 'solo los suyos';
  assert pg_temp.falla(format('select app.fn_programar_sin_protocolo(%L, ''indicacion'')', pg_temp.t('unoa'))) is not null;
  x.id := pg_temp.t('unoa'); x.servicio_id := pg_temp.k('sa');
  assert app.valoraciones_que_faltan(x) = '[]'::jsonb, 'ni con el nombre del otro servicio';
end $$;
reset role;

-- Y los pacientes de antes de esta regla: la puesta al día los corrige servicio por servicio, sin tocar a la vecina.
do $$
declare v_version integer;
begin
  set local session_replication_role = replica;
  update public.estancias set estado = 'listo_para_programar' where id in (pg_temp.t('unoa'), pg_temp.t('unob'));
  set local session_replication_role = origin;
  select version into v_version from public.estancias where id = pg_temp.t('unob');
  perform app.sincronizar_programar_del_servicio(pg_temp.k('sa'));
  assert (select estado from public.estancias where id = pg_temp.t('unoa')) = 'recien_ingresado';
  assert (select estado = 'listo_para_programar' and version = v_version from public.estancias where id = pg_temp.t('unob')), 'la vecina no cambia';
end $$;

rollback;
