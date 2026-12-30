-- 1463 · Un médico de la colegiada ve y toca solo lo que su jefe ya subió; quien modera, los requisitos de lo subido o de lo suyo.
-- Con dos hospitales y dos servicios de Argus en A (lib/quirofano_mover.sql): Ana (Ortopedia) modera y es jefa; Dani es jefe de
-- Cirugía General. De la colegiada: Lía (médica) y Nora (asistente), de Cirugía General; Uri, de Urología, que no está en Argus; y
-- Gil, de Cirugía General en la vecina. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(pg_temp.dia('u' || h))) y (l);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k('s' || h), tipo::public.tipo_personal, initcap(n)
    from (values ('lia', 'a', 'colegiada_medico'), ('nora', 'a', 'colegiada_asistente'), ('uri', 'a', 'colegiada_medico'),
                 ('gil', 'b', 'colegiada_medico')) x (n, h, tipo);
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
  select pg_temp.k('p-' || n), pg_temp.k('u' || h), pg_temp.k('s' || h), papel::public.tipo_personal, sv
    from (values ('lia', 'a', 'colegiada_medico', 'Cirugía general'), ('nora', 'a', 'colegiada_asistente', 'Cirugía general'),
                 ('uri', 'a', 'colegiada_medico', 'Urología'), ('gil', 'b', 'colegiada_medico', 'Cirugía general')) x (n, h, papel, sv);
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from unnest(array['lia', 'nora', 'uri', 'gil']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  select pg_temp.k(n), pg_temp.k('s' || h), pg_temp.k('u' || h), 'colegiada', pg_temp.k('p-' || n), true, false, 'pin', true
    from (values ('lia', 'a'), ('nora', 'a'), ('uri', 'a'), ('gil', 'b')) x (n, h);

-- De Cirugía General: «sube» (subida) y «guarda» (no), en la cola; con lugar en la mesa, «sube-l» y «pone-l», que su jefe puso sin
-- subirla; «guarda-l», programada en su sala propia; «guarda-s», suspendida. De Urología, una pendiente, «uro». De Ortopedia, «mia», que Ana no ha subido.
insert into t values ('mia', pg_temp.externa('a', 1, '47.09', 'De prueba'));
do $$
declare v_pa uuid; v_cx uuid; u uuid := pg_temp.k('ua'); s uuid := pg_temp.k('sc'); n text; i integer := 0;
begin
  foreach n in array array['sube', 'guarda', 'sube-l', 'guarda-l', 'guarda-s', 'pone-l'] loop
    i := i + 1;
    insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo)
      values (u, s, '980157500' || i, '1M1990OR', 'Paciente ' || n) returning id into v_pa;
    insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                                 diagnostico_cie10, diagnostico_texto)
      values (u, s, v_pa, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia') returning id into v_cx;
    insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por,
        declarado_en, enviada_el, clave_idempotencia)
      values (u, s, v_cx, 40, current_date - 3, current_date - 3, current_date - 3, pg_temp.k('p-dani'), now(), current_date - 2, gen_random_uuid());
    insert into t values (n, v_cx);
  end loop;
end $$;
-- Dos internados de Cirugía General con su protocolo completo: «piso» y «piso-sube», que su jefe sube más adelante.
do $$
declare e uuid; p record; n text; i integer := 0;
begin
  perform pg_temp.soy('dani');
  foreach n in array array['piso', 'piso-sube'] loop
    i := i + 1;
    e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente ' || n, 'urgencias', p_nss => '980157600' || i, p_agregado => '1M1990OR',
           p_diagnostico_cie10 => 'S52.5', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo', p_sin_alergias_conocidas => true,
           p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
    perform app.fn_capturar_laboratorios(p_estancia => e, p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now());
    perform app.fn_capturar_valoracion(p_estancia => e, p_tipo => 'vpa', p_resultado => 'apto');
    for p in select id from public.pendientes where estancia_id = e and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
      perform app.fn_decidir_pendiente(p.id, 'hecho');
    end loop;
    perform pg_temp.guardar(n, e);
  end loop;
end $$;
insert into public.colegiada_pendientes (id, unidad_id, servicio_id, servicio_hospital_id, anotada_por, paciente_nombre, nss, agregado, edad,
    diagnostico_cie10, diagnostico_texto, procedimiento_cie9, procedimiento_texto, cirujano_nombre, duracion_min, procedencia)
  select pg_temp.k('uro'), pg_temp.k('ua'), pg_temp.k('sa'),
         (select x.id from public.servicios_hospital x where x.unidad_id = pg_temp.k('ua') and x.nombre = 'Urología' and x.quitado_en is null),
         pg_temp.k('p-uri'), 'Paciente uro', '9801575009', '1F1970OR', 56, 'N20.0', 'Lito de prueba', '55.04', 'De prueba', 'Dr. Uno', 60, 'Externo';
insert into t values ('uro', pg_temp.k('uro'));

create function pg_temp.pon(c text, e integer, turno text default 'matutino') returns text language sql stable as $$
  select format('select app.fn_mesa_apartar(%L, %L, %L, %L, %L, %s::smallint, false, 60)', case c when 'uro' then 'pendiente' else 'cirugia' end,
    pg_temp.t(c), pg_temp.t('sala-a'), pg_temp.dia('ua'), turno, e) $$;
create function pg_temp.prog(c text) returns uuid language sql security definer as
  $$ select id from public.programaciones_quirofano where cirugia_id = pg_temp.t(c) and liberada_en is null $$;
create function pg_temp.lunes() returns date language sql security definer as $$ select app.lunes_de(pg_temp.dia('ua')) $$;
-- Lo que sale en la cola de quien mira, por nombre.
create function pg_temp.cola() returns text language sql as $$
  select coalesce(string_agg(replace(x #>> '{paciente,nombre}', 'Paciente ', ''), ',' order by x #>> '{paciente,nombre}'), '')
    from jsonb_array_elements(app.mesa_cola(null)) x $$;
create function pg_temp.lista() returns text language sql as $$
  select coalesce(string_agg(replace(x #>> '{paciente,nombre}', 'Paciente ', ''), ',' order by x #>> '{paciente,nombre}'), '')
    from jsonb_array_elements(app.mesa_cirugias(pg_temp.lunes()) -> 'cirugias') x $$;
-- Los nombres que enseña la semana de la mesa, de los lugares ocupados.
create function pg_temp.semana() returns text language sql as $$
  select coalesce(string_agg(replace(e #>> '{cirugia,paciente,nombre}', 'Paciente ', ''), ',' order by e #>> '{cirugia,paciente,nombre}'), '')
    from jsonb_array_elements(app.mesa_semana(pg_temp.lunes()) -> 'turnos') w, jsonb_array_elements(w -> 'espacios') e
   where e #>> '{cirugia,paciente,nombre}' is not null $$;
create function pg_temp.datos(c text) returns text language sql security definer as $$
  select concat_ws('|', d.donadores, d.duracion_min, d.adelantada_en is not null, d.subida_en is not null)
    from public.mesa_cirugia_datos d where d.ref_id = pg_temp.t(c) $$;
create function pg_temp.codigo(c text) returns text language sql security definer as $$
  select procedimiento_planeado_cie9 from public.cirugias where id = pg_temp.t(c) $$;
create function pg_temp.sin_codigo(c text) returns void language sql security definer as $$
  update public.cirugias set procedimiento_planeado_cie9 = null where id = pg_temp.t(c) $$;
create function pg_temp.requisitos(c text, d text default '{"donadores": 1}') returns text language sql as $$
  select format('select app.fn_mesa_requisitos(''cirugia'', %L, %L)', pg_temp.t(c), d) $$;
create function pg_temp.adelanta(c text) returns text language sql as $$
  select format('select app.fn_mesa_adelantar(''cirugia'', %L, true)', pg_temp.t(c)) $$;
create function pg_temp.completa(c text) returns text language sql as $$
  select format('select app.fn_mesa_completar_codigo(''cirugia'', %L, ''47.09'', ''De prueba'')', pg_temp.t(c)) $$;
create function pg_temp.sube(c text, si boolean) returns text language sql as $$
  select format('select app.fn_mesa_subir(''cirugia'', %L, %L)', pg_temp.t(c), si) $$;
create function pg_temp.pide(c text, p uuid) returns text language sql as $$
  select format('select app.fn_mesa_pedir_lugar(%L, ''cirugia'', %L)', p, pg_temp.t(c)) $$;
create function pg_temp.dura(c text, m integer) returns text language sql as $$
  select format('select app.fn_mesa_duracion(%L, null, %s)', pg_temp.prog(c), m) $$;
create function pg_temp.peticion(c text, quien text) returns uuid language sql security definer as $$
  insert into public.mesa_peticiones (unidad_id, servicio_id, ciclo_id, programacion_id, pide_servicio_hospital_id, ref_tipo, ref_id, duracion_min, pedida_por)
    select p.unidad_id, pg_temp.k('sa'), pg_temp.k('ciclo-a'), p.id, x.servicio_hospital_id, 'pendiente', x.id, 60, pg_temp.k(quien)
      from public.programaciones_quirofano p, public.colegiada_pendientes x where p.id = pg_temp.prog(c) and x.id = pg_temp.t('uro') returning id $$;
-- El nombre en las peticiones de la semana, y los que quedaron fuera de un turno.
create function pg_temp.pedidas() returns text language sql as $$
  select string_agg(coalesce(x #>> '{cirugia,paciente,nombre}', 'sin nombre'), ',') from jsonb_array_elements(app.mesa_semana(pg_temp.lunes()) -> 'peticiones') x $$;
create function pg_temp.fuera() returns text language sql as $$
  select string_agg(coalesce(x #>> '{paciente,nombre}', 'sin nombre'), ',' order by x #>> '{paciente,nombre}') from jsonb_array_elements(app.mesa_semana(pg_temp.lunes()) -> 'fueraDeTurno') x $$;
create function pg_temp.saca() returns void language sql security definer as $$
  update public.programaciones_quirofano set espacio = null where id in (pg_temp.prog('guarda-l'), pg_temp.prog('sube')) $$;
create function pg_temp.propone(c text) returns void language sql security definer as
  $$ update public.programaciones_quirofano set aceptacion = 'pendiente' where id = pg_temp.prog(c) $$;
create function pg_temp.en_su_sala(c text) returns void language sql security definer as
  $$ update public.programaciones_quirofano set origen = 'mi_servicio', ciclo_id = null where id = pg_temp.prog(c) $$;
create function pg_temp.la_mueven(c text, si boolean) returns void language sql security definer as $$
  update public.programaciones_quirofano set ciclo_id = case when si then pg_temp.k('ciclo-a') end where id = pg_temp.prog(c) $$;
-- Se opera la primera de un internado, que conserva su lugar, y se le anota otra.
create function pg_temp.opera_y_otra(c text) returns uuid language plpgsql security definer as $$
declare v_primera uuid; v_otra uuid;
begin
  update public.cirugias set estado = 'realizada' where estancia_id = pg_temp.t(c) and estado = 'programada' returning id into strict v_primera;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
    select unidad_id, servicio_id, paciente_id, estancia_id, 'piso', 'Otra de prueba', diagnostico_cie10, diagnostico_texto
      from public.cirugias where id = v_primera returning id into v_otra;
  update public.estancias set estado = 'listo_para_programar' where id = pg_temp.t(c);
  return v_otra;
end $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  v_pet uuid; v_pet2 uuid; v_uro uuid; v_otra uuid; q text; r jsonb;
begin
  -- Dani, jefe de Cirugía General: lo suyo, subido o no. Da lugar a dos y suspende otra.
  perform pg_temp.soy('dani');
  execute pg_temp.sube('sube', true);
  execute pg_temp.sube('sube-l', true);
  execute replace(pg_temp.sube('piso-sube', true), '''cirugia''', '''estancia''');
  execute pg_temp.pon('sube-l', 1);
  execute pg_temp.pon('guarda-l', 2);
  perform pg_temp.en_su_sala('guarda-l');
  execute pg_temp.pon('pone-l', 3);
  execute pg_temp.pon('guarda-s', 1, 'vespertino');
  perform app.fn_suspender(pg_temp.t('guarda-s'), 'suspendida', 'falta_insumos', 'Detalle ficticio', 'Conseguir la placa');
  assert pg_temp.cola() = 'guarda,guarda-s,piso,piso-sube,sube' and pg_temp.lista() = 'guarda-l,guarda-s,pone-l,sube-l'
     and pg_temp.semana() = 'guarda-l,pone-l,sube-l',
    format('dani %s / %s / %s', pg_temp.cola(), pg_temp.lista(), pg_temp.semana());

  -- ── Lo que ve ──
  perform pg_temp.soy('lia');
  assert pg_temp.cola() = 'piso-sube,sube' and pg_temp.lista() = 'pone-l,sube-l' and pg_temp.semana() = 'pone-l,sube-l',
    format('lia %s / %s / %s', pg_temp.cola(), pg_temp.lista(), pg_temp.semana());
  perform pg_temp.soy('nora');
  assert pg_temp.semana() = 'pone-l,sube-l' and pg_temp.falla('select app.mesa_cola(null)') ->> 'codigo' = '42501', 'nora ' || pg_temp.semana();
  perform pg_temp.soy('uri');
  assert pg_temp.cola() = 'uro' and pg_temp.lista() = '' and pg_temp.semana() = '', 'uri ' || pg_temp.cola();
  perform pg_temp.soy('gil');
  assert pg_temp.cola() = '' and pg_temp.lista() = '' and pg_temp.semana() = '', 'la vecina ve algo';
  perform pg_temp.soy('ana');
  assert pg_temp.cola() = 'Externa Ficticia 1,piso-sube,sube,uro' and pg_temp.semana() = 'guarda-l,pone-l,sube-l', format('ana %s / %s', pg_temp.cola(), pg_temp.semana());

  -- ── Lo que toca ──
  -- Lo que no se ha subido no existe para Lía, ni para la vecina ni para Uri; y nada cambia.
  perform pg_temp.sin_codigo(n) from unnest(array['sube', 'guarda']) n;
  foreach q in array array[pg_temp.requisitos('guarda'), pg_temp.completa('guarda'), pg_temp.sube('guarda', true), pg_temp.sube('sube', false),
                           pg_temp.pide('guarda', pg_temp.prog('sube-l'))] loop
    perform pg_temp.soy('lia');
    assert pg_temp.falla(q) ->> 'codigo' in ('P0002', 'P0001') and (pg_temp.no_la_ve(q) or q like '%pedir_lugar%'), 'lia: ' || q || pg_temp.falla(q);
    perform pg_temp.soy('gil');
    assert pg_temp.no_la_ve(q), 'gil: ' || q || pg_temp.falla(q);
  end loop;
  perform pg_temp.soy('lia');
  assert pg_temp.no_la_ve(pg_temp.pon('guarda', 1, 'vespertino')) and pg_temp.no_la_ve(pg_temp.pon('guarda-s', 1, 'vespertino')), 'aparta';
  assert pg_temp.falla(pg_temp.dura('guarda-l', 45)) ->> 'codigo' = '42501'
     and pg_temp.falla(format('select app.fn_mesa_liberar(%L, null, null, null, null)', pg_temp.prog('guarda-l'))) ->> 'codigo' = '42501', 'mueve';
  foreach q in array array[pg_temp.requisitos('piso'), pg_temp.completa('piso'), pg_temp.sube('piso', true), pg_temp.pon('piso', 1, 'vespertino')] loop
    assert pg_temp.no_la_ve(replace(q, '''cirugia''', '''estancia''')), 'internado: ' || q;
  end loop;
  execute replace(pg_temp.completa('piso-sube'), '''cirugia''', '''estancia''');
  execute replace(pg_temp.requisitos('piso-sube'), '''cirugia''', '''estancia''');
  assert pg_temp.datos('piso') is null and pg_temp.datos('piso-sube') = '1|f|t' and pg_temp.codigo('guarda') is null and pg_temp.datos('guarda') is null and pg_temp.min(pg_temp.prog('guarda-l')) = 60, 'algo cambió';
  -- Lo subido, sí: requisitos, código, lugar y duración.
  execute pg_temp.requisitos('sube');
  execute pg_temp.completa('sube');
  assert pg_temp.datos('sube') = '1|f|t' and pg_temp.codigo('sube') = '47.09', pg_temp.datos('sube');
  execute pg_temp.dura('sube-l', 45);
  execute pg_temp.pon('sube', 1, 'vespertino');
  assert pg_temp.min(pg_temp.prog('sube-l')) = 45 and pg_temp.prog('sube') is not null, 'lo subido';
  -- La que su jefe puso en la mesa sin subirla: la maneja igual, pero no la sube. La de su sala propia, solo si pasa a la mesa.
  execute pg_temp.requisitos('pone-l');
  execute pg_temp.dura('pone-l', 45);
  perform app.fn_mesa_mover(pg_temp.prog('pone-l'), null, pg_temp.t('sala-a'), pg_temp.dia('ua'), 'vespertino', 2::smallint);
  assert pg_temp.no_la_ve(pg_temp.sube('pone-l', true)) and pg_temp.min(pg_temp.prog('pone-l')) = 45 and pg_temp.datos('pone-l') like '1|%|f|f',
    'colocada: ' || pg_temp.datos('pone-l');
  perform pg_temp.la_mueven('guarda-l', true);
  assert pg_temp.lista() = 'guarda-l,pone-l,sube,sube-l', 'pasó a la mesa: ' || pg_temp.lista();
  perform pg_temp.la_mueven('guarda-l', false);
  perform pg_temp.soy('gil');
  assert pg_temp.no_la_ve(pg_temp.requisitos('pone-l')) and pg_temp.lista() = '', 'la vecina, la colocada';
  -- Su jefe la quita de la mesa sin haberla subido: se oculta otra vez.
  perform pg_temp.soy('dani');
  perform app.fn_mesa_liberar(pg_temp.prog('pone-l'), null, null, null, null);
  assert pg_temp.cola() like '%pone-l%', 'regresa a su cola';
  perform pg_temp.soy('lia');
  assert pg_temp.lista() = 'sube,sube-l' and pg_temp.cola() not like '%pone-l%' and pg_temp.semana() = 'sube,sube-l'
     and pg_temp.no_la_ve(pg_temp.requisitos('pone-l')) and pg_temp.no_la_ve(pg_temp.completa('pone-l'))
     and pg_temp.no_la_ve(pg_temp.pon('pone-l', 2, 'vespertino')), 'la quitó de la mesa: ' || pg_temp.lista();
  -- Uri, de un servicio que no está en Argus, igual que antes: su pendiente es suya; lo de otro, no.
  perform pg_temp.soy('uri');
  execute format('select app.fn_mesa_requisitos(''pendiente'', %L, ''{"vpo": true, "vpa": true, "labs": true}'')', pg_temp.t('uro'));
  assert pg_temp.no_la_ve(pg_temp.requisitos('sube')) and pg_temp.no_la_ve(pg_temp.completa('guarda')), 'uri';
  execute pg_temp.pon('uro', 2, 'vespertino') into r;
  v_uro := r ->> 'programacion_id';
  -- Lía pide ese lugar para una subida; para otra, no. Lo que pide su jefe para una que no ha subido, lo ve sin el nombre.
  perform pg_temp.soy('lia');
  assert pg_temp.no_la_ve(pg_temp.pide('guarda', v_uro)), 'pide';
  execute replace(pg_temp.pide('piso-sube', v_uro), '''cirugia''', '''estancia''') into r;
  assert pg_temp.pedidas() = 'Paciente piso-sube', pg_temp.pedidas();
  perform pg_temp.soy('uri');
  perform app.fn_mesa_responder_peticion((r ->> 'peticion_id')::uuid, false);
  perform pg_temp.soy('dani');
  execute pg_temp.pide('guarda', v_uro);
  perform pg_temp.soy('lia');
  assert pg_temp.pedidas() = 'sin nombre', pg_temp.pedidas();
  perform pg_temp.soy('dani');
  assert pg_temp.pedidas() = 'Paciente guarda', pg_temp.pedidas();

  -- Peticiones y propuestas: contesta por lo subido.
  v_pet := pg_temp.peticion('guarda-l', 'p-uri');
  v_pet2 := pg_temp.peticion('sube-l', 'p-uri');
  perform pg_temp.propone(n) from unnest(array['guarda-l', 'sube-l']) n;
  perform pg_temp.soy('lia');
  assert pg_temp.no_la_ve(format('select app.fn_mesa_responder_peticion(%L, false)', v_pet))
     and pg_temp.no_la_ve(format('select app.fn_mesa_responder_propuesta(%L, true)', pg_temp.prog('guarda-l'))), 'contesta';
  assert (select array_agg((x ->> 'programacionId')::uuid) from jsonb_array_elements(app.mesa_bandeja() -> 'mePiden') x) = array[pg_temp.prog('sube-l')]
     and jsonb_array_length(app.mesa_bandeja() -> 'propuestas') = 1, 'bandeja ' || app.mesa_bandeja();
  assert app.fn_mesa_responder_peticion(v_pet2, false) ->> 'estado' = 'rechazada'
     and app.fn_mesa_responder_propuesta(pg_temp.prog('sube-l'), true) ->> 'aceptacion' = 'aceptada', 'contesta lo subido';
  perform pg_temp.soy('dani');
  assert jsonb_array_length(app.mesa_bandeja() -> 'mePiden') = 1
     and app.fn_mesa_responder_peticion(v_pet, false) ->> 'estado' = 'rechazada'
     and app.fn_mesa_responder_propuesta(pg_temp.prog('guarda-l'), true) ->> 'aceptacion' = 'aceptada', 'el jefe';

  -- ── Quien modera: requisitos y adelantar, de lo subido o de su propio servicio ──
  perform pg_temp.soy('ana');
  assert pg_temp.no_la_ve(pg_temp.requisitos('guarda')) and pg_temp.no_la_ve(pg_temp.requisitos('guarda', '{}'))
     and pg_temp.no_la_ve(pg_temp.adelanta('guarda')) and pg_temp.no_la_ve(replace(pg_temp.requisitos('piso'), '''cirugia''', '''estancia'''))
     and pg_temp.no_la_ve(pg_temp.completa('guarda')), 'modera';
  assert pg_temp.datos('guarda') is null, 'cambió';
  execute pg_temp.requisitos('mia');
  execute pg_temp.requisitos('guarda-l');  -- ya tiene lugar: la ve en la mesa
  execute pg_temp.adelanta('guarda-l');
  assert pg_temp.datos('guarda-l') = '1|60|t|f', pg_temp.datos('guarda-l');
  execute pg_temp.adelanta('mia');
  execute pg_temp.requisitos('sube-l', '{"donadores": 2}');
  execute pg_temp.adelanta('sube-l');
  execute format('select app.fn_mesa_adelantar(''pendiente'', %L, true)', pg_temp.t('uro'));
  assert pg_temp.datos('mia') = '1|t|f' and pg_temp.datos('sube-l') like '2|%|t|t', pg_temp.datos('mia') || pg_temp.datos('sube-l');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.requisitos('sube-l')) and pg_temp.no_la_ve(pg_temp.adelanta('sube-l')), 'la vecina que modera';

  -- El jefe la quita de la colegiada: con lugar en la mesa sigue a la vista; sin él, deja de estar para Lía.
  perform pg_temp.soy('dani');
  execute pg_temp.sube('sube-l', false);
  perform pg_temp.soy('lia');
  assert pg_temp.semana() = 'sube,sube-l', 'con lugar: ' || pg_temp.semana();
  perform pg_temp.saca();
  assert pg_temp.fuera() = 'Paciente sube,sin nombre', pg_temp.fuera();
  perform pg_temp.soy('dani');
  perform app.fn_mesa_liberar(pg_temp.prog('sube-l'), null, null, null, null);
  perform pg_temp.soy('lia');
  assert pg_temp.cola() = 'piso-sube' and pg_temp.no_la_ve(pg_temp.requisitos('sube-l')), 'la quitó: ' || pg_temp.cola();

  -- Un internado que su jefe puso en la mesa: Lía la maneja. Ya operada, la sigue viendo; la otra que se le anote, no, hasta que se suba.
  perform pg_temp.soy('dani');
  execute replace(pg_temp.completa('piso'), '''cirugia''', '''estancia''');
  perform app.fn_mesa_liberar(pg_temp.prog('sube'), null, null, null, null);
  execute replace(pg_temp.pon('piso', 1, 'vespertino'), '''cirugia''', '''estancia''');
  perform pg_temp.soy('lia');
  execute replace(pg_temp.requisitos('piso'), '''cirugia''', '''estancia''');
  assert pg_temp.lista() like '%piso%', 'colocada, internado: ' || pg_temp.lista();
  v_otra := pg_temp.opera_y_otra('piso');
  assert pg_temp.lista() like '%piso%' and pg_temp.semana() like '%piso%' and pg_temp.cola() = 'piso-sube,sube',
    format('operada %s / %s / %s', pg_temp.lista(), pg_temp.semana(), pg_temp.cola());
  foreach q in array array[pg_temp.requisitos('piso'), pg_temp.completa('piso'), pg_temp.pon('piso', 2)] loop
    assert pg_temp.no_la_ve(replace(q, '''cirugia''', '''estancia''')), 'la otra del internado: ' || q;
    assert pg_temp.no_la_ve(replace(q, pg_temp.t('piso')::text, v_otra::text)), 'la otra, por su id: ' || q;
  end loop;
  perform pg_temp.soy('gil');
  assert pg_temp.no_la_ve(replace(pg_temp.requisitos('piso'), '''cirugia''', '''estancia''')), 'la vecina, el internado';
  perform pg_temp.soy('dani');
  assert pg_temp.cola() like '%piso,%', 'su jefe sí: ' || pg_temp.cola();
  execute replace(pg_temp.sube('piso', true), '''cirugia''', '''estancia''');
  perform pg_temp.soy('lia');
  assert pg_temp.cola() = 'piso,piso-sube,sube', 'subida: ' || pg_temp.cola();
  execute replace(pg_temp.requisitos('piso'), '''cirugia''', '''estancia''');
end $$;
reset role;

-- La regla contesta sí o no, nunca vacío, y no se llama desde la app.
do $$
begin
  assert app.mesa_es_suyo('{"rol": "jefe", "sh": null}', gen_random_uuid(), null) is false
     and app.mesa_es_suyo(jsonb_build_object('rol', 'jefe', 'sh', pg_temp.k('x'), 'argus', null), pg_temp.k('x'), pg_temp.k('sc')) is false
     and app.mesa_es_suyo('{}', null, null) is false and app.mesa_subida(pg_temp.k('ub'), 'cirugia', pg_temp.t('sube')) is false
     and app.mesa_subida(pg_temp.k('ua'), 'cirugia', null) is false and app.mesa_subida(pg_temp.k('ua'), null, null) is false, 'vacío';
  assert not exists (select from pg_proc p where p.pronamespace = 'app'::regnamespace
                       and p.proname in ('mesa_de_su_servicio', 'mesa_es_suyo', 'mesa_subida', 'mesa_la_toca', 'mesa_ve', 'tablero_colegiado', 'panel_colegiada')
                       and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))), 'permiso';
end $$;
rollback;
