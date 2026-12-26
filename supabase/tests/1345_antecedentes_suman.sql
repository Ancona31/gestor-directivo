-- 1345 · Alergias, crónicas y anticoagulante no se pisan: agregar suma, quitar confirma la lista que hay, y «Deshacer»
-- regresa solo lo propio. Con el interruptor encendido y apagado. Dos hospitales y otro servicio del mismo hospital: la
-- vecina no ve ni toca nada. La concurrencia real está en 1345_antecedentes_a_la_vez.sh. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1345-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true) $$;
create function pg_temp.falla(q text) returns jsonb language plpgsql as $$
declare s text; h text; d text; m text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint, d = pg_exception_detail, m = message_text;
  return jsonb_build_object('codigo', s, 'pista', h, 'mensaje', m, 'detalle', case when d like '{%' then d::jsonb end);
end $$;

-- ua: Ortopedia (Ana y Beto) y Cirugía (Dora). ub: Ortopedia (Carla).
insert into public.unidades (id, nombre) values (pg_temp.k('ua'), 'Hospital A'), (pg_temp.k('ub'), 'Hospital B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'g1345-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'g1345-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'g1345-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'g1345-%';
create temp table gente (n text, u text, s text);
insert into gente values ('ana', 'ua', 'sa'), ('beto', 'ua', 'sa'), ('dora', 'ua', 'sd'), ('carla', 'ub', 'sb');
insert into auth.users (id, is_anonymous) select pg_temp.k(n), true from gente;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'residente', initcap(n) || ' Ficticia' from gente;
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select pg_temp.k('p-' || n), pg_temp.k(u), pg_temp.k(s), 'R2' from gente;
do $$
declare x record; v text; s text := '';
begin
  for x in select g.* from gente g order by g.s, g.n loop
    if s <> x.s then  -- un enlace por servicio: hacer otro cierra las sesiones del primero
      v := app.crear_enlace(pg_temp.k(x.s), 'personal');
      s := x.s;
    end if;
    perform app.canjear_enlace(v, pg_temp.k(x.n), 'prueba', null);
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.k('p-' || x.n) where id = pg_temp.k(x.n);
  end loop;
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true), app.proteger_guardados(pg_temp.k('sb'), 'piso', true),
          app.proteger_guardados(pg_temp.k('sd'), 'piso', true);
end $$;
create temp table e (n text primary key, id uuid);
create function pg_temp.e(p text) returns uuid language sql as $$ select id from e where n = p $$;
create function pg_temp.ingresa(p text, i int) returns void language sql as $$
  insert into e select p, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
    p_nss => '94100000' || to_char(i, 'FM00'), p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
    p_diagnostico_texto => 'Fractura de prueba',
    p_sin_contestar => array['cronicas', 'alergias', 'anticoagulante']) ->> 'estancia_id')::uuid $$;
-- Vacía es «Ninguna» tocada; quitar lo último va con «quita».
create function pg_temp.pon(p text, preg text, r text[], visto text, clave text default null, conf text[] default null)
returns jsonb language sql as $$
  select app.fn_contestar_antecedente(pg_temp.e(p), preg, r, jsonb_build_object(preg, visto::jsonb),
    case when clave is not null then pg_temp.k(clave) end, conf, p_ninguna => cardinality(r) = 0) $$;
create function pg_temp.quita(p text, preg text, x text, visto text[], clave text default null, conf boolean default true)
returns jsonb language sql as $$
  select app.fn_contestar_antecedente(pg_temp.e(p), preg, array_remove(visto, x), jsonb_build_object(preg, visto),
    case when clave is not null then pg_temp.k(clave) end, case when conf then visto end) $$;
create function pg_temp.hay(p text, preg text) returns jsonb language sql as
  $$ select app.antecedente_anotado(x, preg) from public.estancias x where x.id = pg_temp.e(p) $$;
create function pg_temp.abierta(p text, t text) returns boolean language sql as $$
  select exists (select from public.pendientes x where x.estancia_id = pg_temp.e(p) and x.tipo::text = t and x.estado = 'abierto') $$;

do $$
declare r jsonb; v jsonb;
begin
  perform pg_temp.soy('ana');
  for i in 1 .. 9 loop perform pg_temp.ingresa('p' || i, i); end loop;
  assert pg_temp.hay('p1', 'alergias') is null and pg_temp.hay('p1', 'cronicas') is null
     and pg_temp.hay('p1', 'anticoagulante') is null, 'sin preguntar';

  -- Agregar suma y no pide confirmar, aunque la pantalla sea vieja.
  r := pg_temp.pon('p1', 'alergias', '{Penicilina}', 'null', 'a1');
  assert r ->> 'nota' = 'Alergia: Penicilina' and r -> 'respuesta' = '["Penicilina"]' and not (r ->> 'ya_estaba')::boolean;
  perform pg_temp.soy('beto');
  r := pg_temp.pon('p1', 'alergias', '{Látex}', 'null', 'b1');
  assert pg_temp.hay('p1', 'alergias') = '["Penicilina", "Látex"]', pg_temp.hay('p1', 'alergias')::text;
  -- «Sin alergias» con la pantalla vieja: no borra; dice qué hay, quién y cuándo.
  v := pg_temp.falla($q$select pg_temp.pon('p1', 'alergias', '{}', 'null')$q$);
  assert v ->> 'codigo' = 'PT409' and v ->> 'pista' = 'confirmar_quitar', v::text;
  assert v #> '{detalle,datos,0,ahora}' = '["Penicilina", "Látex"]' and v #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticia';
  -- Confirma una lista que ya cambió: se pregunta otra vez con la nueva.
  v := pg_temp.falla($q$select pg_temp.pon('p1', 'alergias', '{}', '["Penicilina"]', null, '{Penicilina}')$q$);
  assert v ->> 'pista' = 'confirmar_quitar' and v #> '{detalle,datos,0,ahora}' = '["Penicilina", "Látex"]';
  -- Quitar una, con la lista vista: solo esa.
  assert pg_temp.falla($q$select pg_temp.pon('p1', 'alergias', '{Látex}', '["Penicilina", "Látex"]')$q$) ->> 'pista' = 'confirmar_quitar';
  perform pg_temp.pon('p1', 'alergias', '{Látex}', '["Penicilina", "Látex"]', null, '{Látex,Penicilina}');
  assert pg_temp.hay('p1', 'alergias') = '["Látex"]';
  perform pg_temp.pon('p1', 'alergias', '{}', '["Látex"]', null, '{Látex}');
  assert pg_temp.hay('p1', 'alergias') = '[]', 'confirmada: sin alergias conocidas';

  -- Doble toque o reintento: contesta lo mismo y no repite, ni revive lo que otra persona quitó.
  perform pg_temp.soy('ana');
  r := pg_temp.pon('p1', 'alergias', '{Penicilina}', 'null', 'a1');
  assert (r ->> 'repetido')::boolean and pg_temp.hay('p1', 'alergias') = '[]', r::text;
  v := pg_temp.falla($q$select pg_temp.pon('p1', 'alergias', '{Sulfas}', 'null', 'a1')$q$);
  assert v ->> 'pista' = 'clave_usada';
  assert pg_temp.falla(format('select app.fn_contestar_antecedente(%L, ''alergias'', ''{}'', ''{"cama": 1}'')', pg_temp.e('p1')))
         ->> 'pista' = 'falta_visto';

  -- Crónicas, igual.
  perform pg_temp.pon('p2', 'cronicas', '{diabetes}', 'null');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p2', 'cronicas', '{hipertension}', 'null');
  assert pg_temp.hay('p2', 'cronicas') = '["diabetes", "hipertension"]';
  assert pg_temp.falla($q$select pg_temp.pon('p2', 'cronicas', '{}', 'null')$q$) ->> 'pista' = 'confirmar_quitar';
  -- Anticoagulante: un solo dato. Otra respuesta choca; la misma no.
  perform pg_temp.pon('p2', 'anticoagulante', '{Apixabán}', 'null');
  perform pg_temp.soy('ana');
  v := pg_temp.falla($q$select pg_temp.pon('p2', 'anticoagulante', '{}', 'null')$q$);
  assert v ->> 'pista' = 'dato_cambio' and v #> '{detalle,datos,0,ahora}' = '["Apixabán"]'
     and v #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticia', v::text;
  r := pg_temp.pon('p2', 'anticoagulante', '{Apixabán}', 'null');
  assert (r ->> 'ya_estaba')::boolean;
  perform pg_temp.pon('p2', 'anticoagulante', '{Warfarina}', '["Apixabán"]');
  assert pg_temp.hay('p2', 'anticoagulante') = '["Warfarina"]';
  -- «No» de una y «sí» de otra que no lo vio: choca, aunque la columna diga lo mismo que sin preguntar.
  perform pg_temp.pon('p3', 'anticoagulante', '{}', 'null');
  perform pg_temp.soy('beto');
  assert pg_temp.falla($q$select pg_temp.pon('p3', 'anticoagulante', '{Otro}', 'null')$q$) ->> 'pista' = 'dato_cambio';
end $$;

-- «Deshacer».
create function pg_temp.deshaz(p text, preg text, de text, clave text default null)
returns jsonb language sql as $$
  select app.fn_deshacer_antecedente(pg_temp.e(p), preg, pg_temp.k(de),
    case when clave is not null then pg_temp.k(clave) end) $$;
do $$
declare r jsonb; v jsonb; q text;
begin
  -- «Ninguna» sobre «Sin preguntar»: vuelve a «Sin preguntar» y su pregunta se abre, una sola vez.
  perform pg_temp.soy('ana');
  foreach q in array array['alergias', 'cronicas', 'anticoagulante'] loop
    perform pg_temp.pon('p4', q, '{}', 'null', 'u-' || q);
    assert pg_temp.hay('p4', q) = '[]' and not pg_temp.abierta('p4', 'preguntar_' || q);
    r := pg_temp.deshaz('p4', q, 'u-' || q, 'd-' || q);
    r := pg_temp.deshaz('p4', q, 'u-' || q, 'd-' || q);
    assert (r ->> 'repetido')::boolean and pg_temp.hay('p4', q) is null and pg_temp.abierta('p4', 'preguntar_' || q), q;
  end loop;
  -- Otra persona agregó en medio: se quita solo lo propio.
  perform pg_temp.pon('p5', 'alergias', '{Penicilina,Otra}', 'null', 'a5');
  assert exists (select from public.pendientes x where x.estancia_id = pg_temp.e('p5') and x.estado = 'abierto'
                  and x.descripcion = 'Especificar la alergia «otra»');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p5', 'alergias', '{Látex}', 'null', 'b5');
  assert pg_temp.falla($q$select pg_temp.deshaz('p5', 'alergias', 'a5')$q$) ->> 'codigo' = 'P0002',
         'solo deshace quien lo guardó';
  perform pg_temp.soy('ana');
  perform pg_temp.deshaz('p5', 'alergias', 'a5');
  assert pg_temp.hay('p5', 'alergias') = '["Látex"]' and not pg_temp.abierta('p5', 'preguntar_alergias');
  assert not exists (select from public.pendientes x where x.estancia_id = pg_temp.e('p5') and x.estado = 'abierto'
                      and x.descripcion = 'Especificar la alergia «otra»'), 'su pendiente se va con ella';
  -- Otra persona anotó LO MISMO en medio: ya no se quita. Y quien lo repitió tampoco puede quitarlo.
  perform pg_temp.pon('p6', 'alergias', '{Penicilina}', 'null', 'a6');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p6', 'alergias', '{Penicilina}', 'null', 'b6');
  assert pg_temp.falla($q$select pg_temp.deshaz('p6', 'alergias', 'b6')$q$) ->> 'mensaje' ~ 'también lo anotó';
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p6', 'alergias', 'a6')$q$) ->> 'mensaje' ~ 'también lo anotó';
  assert pg_temp.hay('p6', 'alergias') = '["Penicilina"]';
  -- «Ninguna» y otra agrega: deshacer no borra lo agregado.
  perform pg_temp.pon('p7', 'alergias', '{}', 'null', 'a7');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p7', 'alergias', '{Sulfas}', '[]', 'b7');
  perform pg_temp.soy('ana');
  v := pg_temp.falla($q$select pg_temp.deshaz('p7', 'alergias', 'a7')$q$);
  assert v ->> 'pista' = 'dato_cambio' and v #> '{detalle,datos,0,ahora}' = '["Sulfas"]' and pg_temp.hay('p7', 'alergias') = '["Sulfas"]';
  -- Quitar y deshacer: vuelve.
  perform pg_temp.pon('p7', 'alergias', '{}', '["Sulfas"]', 'q7', '{Sulfas}');
  perform pg_temp.deshaz('p7', 'alergias', 'q7');
  assert pg_temp.hay('p7', 'alergias') = '["Sulfas"]';
  -- Anticoagulante: si otra persona lo cambió, no se toca.
  perform pg_temp.pon('p7', 'anticoagulante', '{Apixabán}', 'null', 'c7');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p7', 'anticoagulante', '{Warfarina}', '["Apixabán"]', 'd7');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p7', 'anticoagulante', 'c7')$q$) ->> 'pista' = 'dato_cambio';
  assert pg_temp.hay('p7', 'anticoagulante') = '["Warfarina"]';
end $$;

-- «Deshacer» regresa lo que ese guardado reemplazó en la base, no lo que se veía, y en su mismo lugar.
do $$
declare r jsonb; v_protegido boolean;
begin
  assert app.lista_regresar('{A,B,C}', '{A,C}', '{A,C}') = '{A,B,C}';
  assert app.lista_regresar('{A,B,C}', '{A,C}', '{A,C,X}') = '{A,B,C,X}';
  assert app.lista_regresar('{A,B}', '{B}', '{X,B}') = '{A,X,B}', 'la primera vuelve a ser la primera';
  assert app.lista_regresar('{A,B,C}', '{C}', '{C,X}') = '{A,B,C,X}';
  assert app.lista_regresar('{A}', '{A,B}', '{A,B,X}') = '{A,X}';
  assert app.lista_regresar('{A,B}', '{}', '{X}') = '{A,B,X}';
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    perform pg_temp.soy('ana');
    perform pg_temp.ingresa('q' || v_protegido, case when v_protegido then 21 else 22 end);
    perform pg_temp.pon('q' || v_protegido, 'alergias', '{Penicilina}', 'null');
    perform pg_temp.pon('q' || v_protegido, 'alergias', '{Penicilina,AINE}', '["Penicilina"]');
    -- Ana la tiene abierta con las dos; Beto agrega Látex; Ana quita Penicilina y deshace.
    perform pg_temp.soy('beto');
    perform pg_temp.pon('q' || v_protegido, 'alergias', '{Penicilina,AINE,Látex}', '["Penicilina", "AINE"]');
    perform pg_temp.soy('ana');
    if v_protegido then
      assert pg_temp.falla($q$select pg_temp.pon('qtrue', 'alergias', '{AINE}', '["Penicilina", "AINE"]')$q$) ->> 'pista' = 'confirmar_quitar';
    end if;
    r := pg_temp.pon('q' || v_protegido, 'alergias', '{AINE,Látex}', '["Penicilina", "AINE", "Látex"]', 'x' || v_protegido,
                     '{Penicilina,AINE,Látex}');
    assert (r ->> 'cambio')::boolean and not r -> 'respuesta' ? 'Penicilina';
    perform pg_temp.deshaz('q' || v_protegido, 'alergias', 'x' || v_protegido);
    assert pg_temp.hay('q' || v_protegido, 'alergias') = '["Penicilina", "AINE", "Látex"]', pg_temp.hay('q' || v_protegido, 'alergias')::text;
    -- Beto agrega después de quitar y antes de deshacer: Penicilina vuelve a su lugar y lo de Beto sigue.
    perform pg_temp.pon('q' || v_protegido, 'alergias', '{}', '["Penicilina", "AINE", "Látex"]', 'y' || v_protegido,
                        '{Penicilina,AINE,Látex}');
    perform pg_temp.soy('beto');
    perform pg_temp.pon('q' || v_protegido, 'alergias', '{Sulfas}', '[]');
    perform pg_temp.soy('ana');
    perform pg_temp.deshaz('q' || v_protegido, 'alergias', 'y' || v_protegido);
    assert pg_temp.hay('q' || v_protegido, 'alergias') = '["Penicilina", "AINE", "Látex", "Sulfas"]';
    -- Lo mismo que ya guardó Beto: no cambió nada, no hay qué deshacer.
    perform pg_temp.soy('beto');
    perform pg_temp.pon('q' || v_protegido, 'cronicas', '{diabetes}', 'null');
    perform pg_temp.pon('q' || v_protegido, 'anticoagulante', '{Apixabán}', 'null');
    perform pg_temp.soy('ana');
    r := pg_temp.pon('q' || v_protegido, 'cronicas', '{diabetes}', 'null', 'z' || v_protegido);
    assert not (r ->> 'cambio')::boolean;
    assert pg_temp.falla(format('select pg_temp.deshaz(%L, ''cronicas'', %L)', 'q' || v_protegido, 'z' || v_protegido)) ->> 'codigo' = 'P0001';
    r := pg_temp.pon('q' || v_protegido, 'anticoagulante', '{Apixabán}', 'null', 'w' || v_protegido);
    assert not (r ->> 'cambio')::boolean;
    assert pg_temp.falla(format('select pg_temp.deshaz(%L, ''anticoagulante'', %L)', 'q' || v_protegido, 'w' || v_protegido)) ->> 'codigo' = 'P0001';
    assert pg_temp.hay('q' || v_protegido, 'cronicas') = '["diabetes"]' and pg_temp.hay('q' || v_protegido, 'anticoagulante') = '["Apixabán"]';
    -- Crónicas y anticoagulante: vuelve lo que había en la base.
    r := pg_temp.pon('q' || v_protegido, 'cronicas', '{diabetes,tiroides}', '["diabetes"]', 'c' || v_protegido);
    perform pg_temp.deshaz('q' || v_protegido, 'cronicas', 'c' || v_protegido);
    assert pg_temp.hay('q' || v_protegido, 'cronicas') = '["diabetes"]';
    r := pg_temp.pon('q' || v_protegido, 'anticoagulante', '{}', '["Apixabán"]', 'n' || v_protegido);
    perform pg_temp.deshaz('q' || v_protegido, 'anticoagulante', 'n' || v_protegido);
    assert pg_temp.hay('q' || v_protegido, 'anticoagulante') = '["Apixabán"]';
  end loop;
  -- Apagado, Ana cambia lo de Beto, que sí veía: «Deshacer» lo regresa.
  r := pg_temp.pon('qfalse', 'anticoagulante', '{Warfarina}', '["Apixabán"]', 'wa');
  perform pg_temp.deshaz('qfalse', 'anticoagulante', 'wa');
  assert pg_temp.hay('qfalse', 'anticoagulante') = '["Apixabán"]';
  r := pg_temp.pon('qfalse', 'cronicas', '{}', '["diabetes"]', 'cr');
  perform pg_temp.deshaz('qfalse', 'cronicas', 'cr');
  assert pg_temp.hay('qfalse', 'cronicas') = '["diabetes"]';
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- Paciente conocido con alergias y la pregunta abierta: confirmar la misma lista la cierra; deshacer la abre.
do $$
begin
  perform pg_temp.soy('ana');
  update public.pacientes set alergias = '{AINE}' where id = (select paciente_id from public.estancias where id = pg_temp.e('p8'));
  perform pg_temp.pon('p8', 'alergias', '{AINE}', '["AINE"]', 'a8');
  assert not pg_temp.abierta('p8', 'preguntar_alergias') and pg_temp.hay('p8', 'alergias') = '["AINE"]';
  perform pg_temp.deshaz('p8', 'alergias', 'a8');
  assert pg_temp.abierta('p8', 'preguntar_alergias') and pg_temp.hay('p8', 'alergias') = '["AINE"]';
  -- «Otra» con su detalle escrito: quitarla no truena y deshacer lo regresa.
  perform pg_temp.pon('p8', 'cronicas', '{otra}', 'null');
  update public.estancias set comorbilidad_otra = 'EPOC' where id = pg_temp.e('p8');
  perform pg_temp.pon('p8', 'cronicas', '{}', '["otra"]', 'o8', '{otra}');
  assert (select comorbilidad_otra is null and comorbilidades = '{}' from public.estancias where id = pg_temp.e('p8'));
  perform pg_temp.deshaz('p8', 'cronicas', 'o8');
  assert (select comorbilidad_otra = 'EPOC' and comorbilidades = '{otra}' from public.estancias where id = pg_temp.e('p8'));
end $$;

-- «No aplica» (o anulada): nadie contestó. No se lee como «Ninguna» ni «No toma», y se puede contestar.
do $$
declare q text; r jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('p10', 10);
  assert app.antecedentes_sin_contestar() -> pg_temp.e('p10')::text = '["anticoagulante", "cronicas"]', 'también abierta';
  foreach q in array array['cronicas', 'anticoagulante', 'alergias'] loop
    perform app.fn_decidir_pendiente((select id from public.pendientes where estancia_id = pg_temp.e('p10')
      and tipo::text = 'preguntar_' || q and estado = 'abierto'), 'no_aplica', 'No coopera');
    assert pg_temp.hay('p10', q) is null, q || ' con «No aplica» no es «no»: ' || pg_temp.hay('p10', q)::text;
  end loop;
  assert app.antecedentes_sin_contestar() -> pg_temp.e('p10')::text = '["anticoagulante", "cronicas"]',
         app.antecedentes_sin_contestar()::text;
  perform pg_temp.soy('dora');
  assert app.antecedentes_sin_contestar() = '{}', 'otro servicio no lo ve';
  perform pg_temp.soy('carla');
  assert app.antecedentes_sin_contestar() = '{}', 'otro hospital tampoco';
  perform pg_temp.soy('ana');
  foreach q in array array['cronicas', 'anticoagulante', 'alergias'] loop
    r := pg_temp.pon('p10', q, '{}', 'null', 'n-' || q);
    assert pg_temp.hay('p10', q) = '[]' and not pg_temp.abierta('p10', 'preguntar_' || q), q || ' ya contestada';
    perform pg_temp.deshaz('p10', q, 'n-' || q);
    assert pg_temp.hay('p10', q) is null and not pg_temp.abierta('p10', 'preguntar_' || q),
           q || ' deshecha: regresa a «No aplica», sin pregunta abierta';
  end loop;
  perform pg_temp.pon('p10', 'cronicas', '{diabetes}', 'null');
  perform pg_temp.pon('p10', 'cronicas', '{}', '["diabetes"]', null, '{diabetes}');
  assert pg_temp.hay('p10', 'cronicas') = '[]', '«Ninguna», confirmada: ninguna';
  assert app.antecedentes_sin_contestar() -> pg_temp.e('p10')::text = '["anticoagulante"]', 'ya contestada';
end $$;

-- «Deshacer» con la pantalla de Ana sin leer: alguien tocó después lo que ella puso, así que no se toca y se dice.
do $$
declare v_protegido boolean; p text; v jsonb;
begin
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    p := 'r' || v_protegido;
    perform pg_temp.soy('ana');
    perform pg_temp.ingresa(p, case when v_protegido then 31 else 32 end);
    perform pg_temp.pon(p, 'alergias', '{AINE}', 'null');
    perform pg_temp.pon(p, 'cronicas', '{tiroides}', 'null');
    perform pg_temp.pon(p, 'anticoagulante', '{}', 'null');
    -- Beto quita la Penicilina de Ana y la vuelve a poner: ya es de Beto.
    perform pg_temp.pon(p, 'alergias', '{AINE,Penicilina}', '["AINE"]', p || 'a1');
    perform pg_temp.soy('beto');
    perform pg_temp.quita(p, 'alergias', 'Penicilina', '{AINE,Penicilina}');
    perform pg_temp.pon(p, 'alergias', '{AINE,Penicilina}', '["AINE"]');
    perform pg_temp.soy('ana');
    v := pg_temp.falla(format('select pg_temp.deshaz(%L, ''alergias'', %L)', p, p || 'a1'));
    assert v ->> 'pista' = 'dato_cambio' and v #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticia', p || coalesce(v::text, ' deshizo');
    assert pg_temp.hay(p, 'alergias') = '["AINE", "Penicilina"]', p || ': la de Beto se queda';
  end loop;
  -- El anticoagulante, igual: nunca «No toma».
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    p := 'r' || v_protegido;
    perform pg_temp.pon(p, 'anticoagulante', '{Apixabán}', '[]', p || 'c1');
    perform pg_temp.soy('beto');
    perform pg_temp.pon(p, 'anticoagulante', '{}', '["Apixabán"]');
    perform pg_temp.pon(p, 'anticoagulante', '{Apixabán}', '[]');
    perform pg_temp.soy('ana');
    v := pg_temp.falla(format('select pg_temp.deshaz(%L, ''anticoagulante'', %L)', p, p || 'c1'));
    assert v ->> 'pista' = 'dato_cambio' and pg_temp.hay(p, 'anticoagulante') = '["Apixabán"]', p || coalesce(v::text, ' deshizo');
    -- Ana deshace dos veces con otra clave; en medio, Beto puso lo mismo.
    perform pg_temp.pon(p, 'cronicas', '{tiroides,diabetes}', '["tiroides"]', p || 'k1');
    perform pg_temp.deshaz(p, 'cronicas', p || 'k1', p || 'd1');
    perform pg_temp.soy('beto');
    perform pg_temp.pon(p, 'cronicas', '{tiroides,diabetes}', '["tiroides"]');
    perform pg_temp.soy('ana');
    v := pg_temp.falla(format('select pg_temp.deshaz(%L, ''cronicas'', %L, %L)', p, p || 'k1', p || 'd2'));
    assert v ->> 'pista' = 'dato_cambio' and pg_temp.hay(p, 'cronicas') = '["tiroides", "diabetes"]', p || coalesce(v::text, ' deshizo');
    -- Dos veces «Deshacer» de «Ninguna», con otra «Ninguna» de Ana en medio: esa se queda.
    perform pg_temp.ingresa(p || 'x', case when v_protegido then 33 else 34 end);
    perform pg_temp.pon(p || 'x', 'cronicas', '{}', 'null', p || 'k2');
    perform pg_temp.deshaz(p || 'x', 'cronicas', p || 'k2', p || 'd3');
    v := pg_temp.falla(format('select pg_temp.deshaz(%L, ''cronicas'', %L, %L)', p || 'x', p || 'k2', p || 'd4'));
    assert v is not null and pg_temp.hay(p || 'x', 'cronicas') is null, p || ' deshecha dos veces';
    perform pg_temp.pon(p || 'x', 'cronicas', '{}', 'null');
    v := pg_temp.falla(format('select pg_temp.deshaz(%L, ''cronicas'', %L, %L)', p || 'x', p || 'k2', p || 'd5'));
    assert v is not null and pg_temp.hay(p || 'x', 'cronicas') = '[]', p || coalesce(v::text, ' deshizo');
  end loop;
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- Quitar la última: «Sin preguntar» y su pregunta abierta otra vez. «Ninguna» solo si se toca.
do $$
declare v_protegido boolean; p text; q text; x text; v jsonb; r jsonb;
begin
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    p := 's' || v_protegido;
    perform pg_temp.soy('ana');
    perform pg_temp.ingresa(p, case when v_protegido then 41 else 42 end);
    foreach q in array array['alergias', 'cronicas'] loop
      x := case q when 'alergias' then 'Látex' else 'diabetes' end;
      perform pg_temp.pon(p, q, array[x], 'null');
      assert not pg_temp.abierta(p, 'preguntar_' || q);
      if v_protegido then
        assert pg_temp.falla(format('select pg_temp.quita(%L, %L, %L, array[%3$L], null, false)', p, q, x)) ->> 'pista' = 'confirmar_quitar';
      end if;
      r := pg_temp.quita(p, q, x, array[x], p || q);
      assert r -> 'respuesta' = 'null' and (r ->> 'cambio')::boolean and r ->> 'nota' is null and (r ->> 'abierta')::boolean, r::text;
      assert pg_temp.hay(p, q) is null and pg_temp.abierta(p, 'preguntar_' || q), p || q || ': sin preguntar';
      -- Repetido, contesta lo mismo y no abre otra.
      r := pg_temp.quita(p, q, x, array[x], p || q);
      assert (r ->> 'repetido')::boolean and r -> 'respuesta' = 'null' and (r ->> 'abierta')::boolean;
      -- «Deshacer»: vuelve y su pregunta se cierra.
      r := pg_temp.deshaz(p, q, p || q);
      assert pg_temp.hay(p, q) = jsonb_build_array(x) and not pg_temp.abierta(p, 'preguntar_' || q) and not (r ->> 'abierta')::boolean, r::text;
      -- Ya sin preguntar, «Ninguna» de Beto: «Deshacer» de Ana no la pisa.
      perform pg_temp.quita(p, q, x, array[x], p || q || '2');
      perform pg_temp.soy('beto');
      perform pg_temp.pon(p, q, '{}', 'null');
      assert pg_temp.hay(p, q) = '[]' and not pg_temp.abierta(p, 'preguntar_' || q);
      perform pg_temp.soy('ana');
      v := pg_temp.falla(format('select pg_temp.deshaz(%L, %L, %L)', p, q, p || q || '2'));
      assert v ->> 'pista' = 'dato_cambio' and pg_temp.hay(p, q) = '[]', coalesce(v::text, 'deshizo');
      -- Quitar algo que otra persona ya quitó diciendo «Ninguna»: se queda «Ninguna».
      r := pg_temp.quita(p, q, x, array[x], null, true);
      assert r -> 'respuesta' = '[]' and pg_temp.hay(p, q) = '[]' and not pg_temp.abierta(p, 'preguntar_' || q);
      -- Agregar una sobre «Ninguna» y deshacer: «Ninguna», que sí se dijo.
      perform pg_temp.pon(p, q, array[x], '[]', p || q || '3');
      perform pg_temp.deshaz(p, q, p || q || '3');
      assert pg_temp.hay(p, q) = '[]' and not pg_temp.abierta(p, 'preguntar_' || q);
    end loop;
    -- Contestadas en el ingreso (nunca hubo pregunta): al quitar la última, nace. Y no se confunde con «Ninguna».
    insert into e select p || 'i', (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || p, 'urgencias',
      p_nss => case when v_protegido then '9410000043' else '9410000044' end, p_agregado => '1M2000OR',
      p_diagnostico_cie10 => 'T14.2', p_diagnostico_texto => 'Fractura de prueba', p_comorbilidades => '{diabetes}',
      p_alergias => '{AINE}') ->> 'estancia_id')::uuid;
    perform pg_temp.quita(p || 'i', 'cronicas', 'diabetes', '{diabetes}');
    perform pg_temp.quita(p || 'i', 'alergias', 'AINE', '{AINE}');
    assert pg_temp.abierta(p || 'i', 'preguntar_cronicas') and pg_temp.abierta(p || 'i', 'preguntar_alergias')
       and pg_temp.hay(p || 'i', 'cronicas') is null and pg_temp.hay(p || 'i', 'alergias') is null;
    -- Deshacer lo agregado cuando lo de antes ya no está: sin preguntar, no «Sin alergias».
    perform pg_temp.pon(p || 'i', 'alergias', '{Penicilina}', 'null');
    perform pg_temp.pon(p || 'i', 'alergias', '{Penicilina,Látex}', '["Penicilina"]', p || 'l');
    perform pg_temp.quita(p || 'i', 'alergias', 'Penicilina', '{Penicilina,Látex}');
    perform pg_temp.deshaz(p || 'i', 'alergias', p || 'l');
    assert pg_temp.hay(p || 'i', 'alergias') is null and pg_temp.abierta(p || 'i', 'preguntar_alergias'), 'nadie dijo que ninguna';
  end loop;
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- El ingreso tras cirugía trae los antecedentes del internamiento anterior: lo que nadie contestó llega null.
do $$
declare v jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('p12', 12);
  perform pg_temp.pon('p12', 'cronicas', '{diabetes}', 'null');
  perform pg_temp.quita('p12', 'cronicas', 'diabetes', '{diabetes}');
  perform pg_temp.pon('p12', 'anticoagulante', '{}', 'null');
  update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = pg_temp.k('p-ana'), cierre_nota = 'prueba'
   where estancia_id = pg_temp.e('p12') and estado = 'abierto';
  perform app.fn_egresar_censo(pg_temp.e('p12'), 'alta_voluntaria', 'propios_medios', null, 'resueltos');
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, entrada_quirofano, salida_quirofano)
    select unidad_id, servicio_id, paciente_id, 'urgencia', 'realizada', now() - interval '3 hours', now() - interval '2 hours'
      from public.estancias where id = pg_temp.e('p12');
  v := app.datos_para_ingreso() #> '{cirugias,0,antecedentes}';
  assert v -> 'comorbilidades' = 'null' and v -> 'anticoagulante' = 'false', v::text;
end $$;

-- Sin clave (pantalla vieja) también se recuerda: «Deshacer» no borra lo que otra persona confirmó.
do $$
begin
  perform pg_temp.soy('ana');
  perform pg_temp.ingresa('p11', 11);
  perform pg_temp.pon('p11', 'alergias', '{Penicilina}', 'null', 'a11');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p11', 'alergias', '{Penicilina}', 'null');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p11', 'alergias', 'a11')$q$) ->> 'mensaje' ~ 'también lo anotó';
  assert pg_temp.hay('p11', 'alergias') = '["Penicilina"]';
end $$;

-- Apagado: agregar suma igual y quitar lo que se veía no se confirma; lo que no se vio, no se quita. «Deshacer» protege.
do $$
declare r jsonb;
begin
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', false);
  perform pg_temp.soy('ana');
  perform pg_temp.pon('p9', 'alergias', '{Penicilina}', 'null', 'a9');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p9', 'alergias', '{Látex}', 'null', 'b9');
  assert pg_temp.hay('p9', 'alergias') = '["Penicilina", "Látex"]', 'apagado: agregar suma';
  -- La misma clave otra vez contesta lo de ahora y no repite.
  r := pg_temp.pon('p9', 'alergias', '{Látex}', 'null', 'b9');
  assert (r ->> 'repetido')::boolean and r -> 'respuesta' = '["Penicilina", "Látex"]';
  perform pg_temp.soy('ana');
  perform pg_temp.deshaz('p9', 'alergias', 'a9');
  assert pg_temp.hay('p9', 'alergias') = '["Látex"]', 'deshacer quita lo suyo y no lo de Beto';
  perform pg_temp.pon('p9', 'cronicas', '{diabetes}', 'null');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p9', 'cronicas', '{tiroides}', 'null');
  assert pg_temp.hay('p9', 'cronicas') = '["diabetes", "tiroides"]';
  -- Quitar no confirma en la base, pero se lleva solo lo quitado: la que otra persona agregó sin que se viera se queda.
  perform pg_temp.pon('p9', 'cronicas', '{diabetes}', '["diabetes", "tiroides"]');
  assert pg_temp.hay('p9', 'cronicas') = '["diabetes"]';
  perform pg_temp.pon('p9', 'cronicas', '{diabetes,cardiopatia}', '["diabetes"]');
  perform pg_temp.quita('p9', 'cronicas', 'diabetes', '{diabetes}', null, false);
  assert pg_temp.hay('p9', 'cronicas') = '["cardiopatia"]', 'apagado, quitar: ' || pg_temp.hay('p9', 'cronicas')::text;
  perform pg_temp.pon('p9', 'cronicas', '{cardiopatia,hipertension}', '["cardiopatia"]');
  perform pg_temp.pon('p9', 'cronicas', '{tiroides}', '["cardiopatia"]');  -- quita una y agrega otra a la vez
  assert pg_temp.hay('p9', 'cronicas') = '["hipertension", "tiroides"]', 'apagado, mezclar: ' || pg_temp.hay('p9', 'cronicas')::text;
  -- «Ninguna» con la lista a la vista se guarda sin confirmar.
  perform pg_temp.pon('p9', 'alergias', '{}', '["Látex"]', 'n9');
  assert pg_temp.hay('p9', 'alergias') = '[]';
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- «Ninguna» o «No» con una pantalla vieja no borra lo de otra persona: se enseña y se pregunta. Encendido y apagado, y
-- también sin lo visto (versión vieja).
do $$
declare v_protegido boolean; p text; q text; x text; y text; v jsonb; intento text;
begin
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    p := 'v' || v_protegido;
    perform pg_temp.soy('ana');
    perform pg_temp.ingresa(p, case when v_protegido then 61 else 62 end);
    foreach q in array array['alergias', 'cronicas', 'anticoagulante'] loop
      x := case q when 'alergias' then 'Penicilina' when 'cronicas' then 'diabetes' else 'Apixabán' end;
      y := case q when 'alergias' then 'Látex' when 'cronicas' then 'tiroides' else 'Warfarina' end;
      perform pg_temp.soy('beto');
      perform pg_temp.pon(p, q, array[x], 'null');
      perform pg_temp.soy('ana');
      foreach intento in array array[
        format('select pg_temp.pon(%L, %L, ''{}'', ''null'')', p, q),
        format('select pg_temp.pon(%L, %L, ''{}'', ''[]'')', p, q),
        format('select pg_temp.pon(%L, %L, ''{}'', %L)', p, q, jsonb_build_array(y)),
        format('select app.fn_contestar_antecedente(%L, %L, ''{}'')', pg_temp.e(p), q),
        format('select app.fn_contestar_antecedente(%L, %L, ''{}'', p_ninguna => false)', pg_temp.e(p), q),
        format('select app.fn_contestar_antecedente(%L, %L, %L)', pg_temp.e(p), q, array[y])] loop
        v := pg_temp.falla(intento);
        assert v ->> 'codigo' = 'PT409' and v #> '{detalle,datos,0,ahora}' = jsonb_build_array(x)
           and v #>> '{detalle,datos,0,por,nombre}' = 'Beto Ficticia', p || ' ' || intento || coalesce(v::text, ' guardó');
        assert pg_temp.hay(p, q) = jsonb_build_array(x), p || q || ': se queda';
      end loop;
      -- Visto y dicho otra vez, sí.
      perform pg_temp.pon(p, q, '{}', jsonb_build_array(x)::text, null, array[x]);
      assert pg_temp.hay(p, q) = '[]', p || q || ': confirmado';
    end loop;
    -- Vio una de dos: la que no vio cuenta.
    perform pg_temp.pon(p, 'alergias', '{Penicilina}', '[]');
    perform pg_temp.soy('beto');
    perform pg_temp.pon(p, 'alergias', '{Látex}', '[]');
    perform pg_temp.soy('ana');
    v := pg_temp.falla(format('select pg_temp.pon(%L, ''alergias'', ''{}'', ''["Penicilina"]'')', p));
    assert v ->> 'pista' = 'confirmar_quitar' and pg_temp.hay(p, 'alergias') = '["Penicilina", "Látex"]';
  end loop;
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- Lo hecho dice lo que hay al leerlo, en todas las listas; la nota no copia la respuesta. En prosa y sin el nombre de quien
-- la cerró en medio: «Ahora: …».
create function pg_temp.notas(p text, preg text) returns setof text language plpgsql as $$
declare x public.pendientes; h jsonb;
begin
  select * into x from public.pendientes y where y.estancia_id = pg_temp.e(p) and y.tipo::text = 'preguntar_' || preg
     and y.estado = 'resuelto' order by y.creado_en desc, y.cerrado_en desc limit 1;
  assert x.cierre_nota = 'Respuesta anotada', preg || ': la nota copia ' || coalesce(x.cierre_nota, 'nada');
  return next app.resultado_de_pendiente(x) ->> 'nota';
  h := app.historial_pendientes(pg_temp.e(p));
  return next (select r ->> 'cierre_nota' from jsonb_array_elements(h -> 'otros') r where r ->> 'id' = x.id::text);
  return query select r ->> 'nota' from jsonb_array_elements(app.pendientes_de_hoy() -> 'pedidos') r where r ->> 'id' = x.id::text;
  return next (select r ->> 'nota' from jsonb_array_elements(app.pendientes_del_servicio() -> 'pedidos') r where r ->> 'id' = x.id::text);
end $$;
create function pg_temp.todas_dicen(p text, preg text, texto text) returns void language plpgsql as $$
begin
  assert (select array_agg(distinct n) = array[texto] and count(n) >= 3 from pg_temp.notas(p, preg) n),
         format('%s %s: %s, no «%s»', p, preg, (select array_agg(n) from pg_temp.notas(p, preg) n), texto);
end $$;
do $$
declare v_protegido boolean; p text;
begin
  foreach v_protegido in array array[true, false] loop
    perform app.proteger_guardados(pg_temp.k('sa'), 'piso', v_protegido);
    p := 'h' || v_protegido;
    perform pg_temp.soy('ana');
    perform pg_temp.ingresa(p, case when v_protegido then 71 else 72 end);
    perform pg_temp.pon(p, 'alergias', '{}', 'null');
    perform pg_temp.pon(p, 'cronicas', '{}', 'null');
    perform pg_temp.pon(p, 'anticoagulante', '{}', 'null');
    perform pg_temp.todas_dicen(p, 'alergias', 'Ahora: sin alergias conocidas');
    perform pg_temp.todas_dicen(p, 'cronicas', 'Ahora: sin enfermedades crónicas');
    perform pg_temp.todas_dicen(p, 'anticoagulante', 'Ahora: no toma anticoagulante');
    perform pg_temp.soy('beto');
    perform pg_temp.pon(p, 'alergias', '{Penicilina}', '[]');
    perform pg_temp.pon(p, 'cronicas', '{hipertension,otra}', '[]');
    perform pg_temp.pon(p, 'anticoagulante', '{Apixabán}', '[]');
    perform pg_temp.todas_dicen(p, 'alergias', 'Ahora: alergia a Penicilina');
    perform pg_temp.todas_dicen(p, 'cronicas', 'Ahora: con hipertensión, otra enfermedad');
    perform pg_temp.todas_dicen(p, 'anticoagulante', 'Ahora: toma Apixabán');
    assert exists (select from public.pendientes x where x.estancia_id = pg_temp.e(p) and x.tipo = 'preguntar_alergias'
                    and x.cerrado_por = pg_temp.k('p-ana')), 'quién contestó no cambia';
    -- Se quita la última: la contestada ya no dice cuál era.
    perform pg_temp.quita(p, 'alergias', 'Penicilina', '{Penicilina}');
    assert (select app.resultado_de_pendiente(x) ->> 'nota' from public.pendientes x where x.estancia_id = pg_temp.e(p)
              and x.tipo = 'preguntar_alergias' and x.estado = 'resuelto') = 'Ahora: sin preguntar';
  end loop;
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
end $$;

-- Las notas viejas, ya guardadas con la respuesta: se corrigen por servicio, sin tocar quién ni cuándo, y otra vez no
-- cambia nada.
do $$
declare foto jsonb; n int;
begin
  perform pg_temp.soy('dora');
  perform pg_temp.ingresa('n-dora', 81);
  perform pg_temp.pon('n-dora', 'alergias', '{}', 'null');
  update public.pendientes set cierre_nota = 'Sin alergias conocidas'
   where estancia_id in (pg_temp.e('n-dora'), pg_temp.e('htrue')) and tipo = 'preguntar_alergias' and estado = 'resuelto';
  update public.pendientes set cierre_nota = 'No coopera'
   where estancia_id = pg_temp.e('htrue') and tipo = 'preguntar_cirugia' and estado <> 'abierto';
  select jsonb_agg(to_jsonb(x) - array['cierre_nota', 'version', 'actualizado_en'] order by x.id) into foto from public.pendientes x;
  n := app.antecedente_notas_sin_respuesta(pg_temp.k('sa'));
  assert n = 1, n::text;
  assert foto = (select jsonb_agg(to_jsonb(x) - array['cierre_nota', 'version', 'actualizado_en'] order by x.id)
                   from public.pendientes x), 'quién, cuándo y lo demás, igual';
  assert (select cierre_nota from public.pendientes where estancia_id = pg_temp.e('n-dora') and tipo = 'preguntar_alergias')
         = 'Sin alergias conocidas', 'el otro servicio, en su vuelta';
  assert exists (select from auditoria.cambios k where k.tabla = 'public.pendientes' and k.servicio_id = pg_temp.k('sa')
                  and k.antes ->> 'cierre_nota' = 'Sin alergias conocidas' and k.despues ->> 'cierre_nota' = 'Respuesta anotada'),
         'lo que decía queda en la bitácora';
  assert app.antecedente_notas_sin_respuesta(pg_temp.k('sa')) = 0, 'otra vez: nada';
  assert app.antecedente_notas_sin_respuesta(pg_temp.k('sd')) = 1;
  assert not exists (select from public.pendientes where cierre_nota ~* '^(sin alergias|alergia:|sin enfermedades|crónicas:|no toma|toma )'
                      and tipo::text ~ '^preguntar_(alergias|cronicas|anticoagulante)$' and servicio_id in (pg_temp.k('sa'), pg_temp.k('sd')));
end $$;

-- «Deshacer» una crónica se lleva lo que nació con ella solo si nadie lo ha tocado.
create function pg_temp.nacido(p text, t text) returns public.pendientes language sql as $$
  select x from public.pendientes x where x.estancia_id = pg_temp.e(p) and x.tipo::text = t
   order by x.estado = 'abierto' desc, x.creado_en desc, x.id limit 1 $$;
do $$
declare n text; i int := 0; v public.pendientes; a uuid;
begin
  foreach n in array array['nada', 'asignada', 'foto', 'subiendo', 'no se pudo', 'valorada', 'resultado', 'cambiada', 'reabierta'] loop
    i := i + 1;
    perform pg_temp.soy('ana');
    insert into e select n, (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente Ficticio ' || n, 'urgencias',
      p_nss => '94120000' || to_char(i, 'FM00'), p_agregado => '1M2000OR', p_diagnostico_cie10 => 'T14.2',
      p_diagnostico_texto => 'Fractura de prueba', p_requiere_protocolo => true,
      p_sin_contestar => array['cronicas']) ->> 'estancia_id')::uuid;
    perform pg_temp.pon(n, 'cronicas', '{tiroides}', 'null', 'c-' || n);
    v := pg_temp.nacido(n, 'vpo');
    assert v.estado = 'abierto' and (pg_temp.nacido(n, 'tomar_tsh')).estado = 'abierto', n || ': nacen';
    perform pg_temp.soy('beto');
    case n
      when 'nada' then null;
      when 'asignada' then
        insert into public.pendiente_asignaciones (unidad_id, servicio_id, pendiente_id, asignada_a, asignada_por, estancia_id)
          values (v.unidad_id, v.servicio_id, v.id, pg_temp.k('p-beto'), pg_temp.k('p-beto'), v.estancia_id);
      when 'foto', 'subiendo' then
        a := (app.fn_reservar_adjunto(v.estancia_id, 'documento', 'application/pdf', 50000, p_titulo => 'Valoración',
                                      p_paginas => 1, p_pendiente => v.id) ->> 'archivo_id')::uuid;
        if n = 'foto' then
          insert into storage.objects (bucket_id, name, metadata)
            select x.bucket, x.ruta, jsonb_build_object('size', x.bytes, 'mimetype', x.mime) from public.archivos x where x.id = a;
          perform app.fn_confirmar_archivo(a, sha256(convert_to(a::text, 'UTF8')));
        end if;
      when 'no se pudo' then
        perform app.fn_modo_aplazar(array[v.id], 'no_se_pudo', 'sin_acceso_venoso');
      when 'valorada' then
        perform app.fn_capturar_valoracion(v.estancia_id, 'vpo', 'no_apto', p_nota => 'Presión alta', p_pendiente => v.id);
      when 'resultado' then
        insert into public.pendiente_resultados_agregados (unidad_id, servicio_id, estancia_id, pendiente_id, texto, creado_por, clave_idempotencia)
          values (v.unidad_id, v.servicio_id, v.estancia_id, v.id, 'Riesgo II', pg_temp.k('p-beto'), gen_random_uuid());
      when 'cambiada' then
        update public.pendientes set datos = datos || '{"nota": "Lo ve Medicina Interna"}' where id = v.id;
      when 'reabierta' then
        -- La cerró y la reabrió. Aunque el reabierto conserve la hora en que nació, ya no es solo de Ana.
        perform app.fn_decidir_pendiente(v.id, 'no_aplica', 'Ya la trae');
        perform app.fn_deshacer_pendiente(v.id);
        set local session_replication_role = replica;
        update public.pendientes set creado_en = v.creado_en where anterior_id = v.id;
        set local session_replication_role = origin;
        v := pg_temp.nacido(n, 'vpo');
        assert v.estado = 'abierto' and v.version = 1 and v.datos ? 'deshace', 'reabierta con su hora de siempre';
    end case;
    perform pg_temp.soy('ana');
    perform pg_temp.deshaz(n, 'cronicas', 'c-' || n);
    assert (pg_temp.nacido(n, 'vpo')).estado = case n when 'nada' then 'cancelado' else 'abierto' end::public.estado_pendiente, n;
    assert (pg_temp.nacido(n, 'tomar_tsh')).estado = 'cancelado', n || ': la que nadie tocó se va';
    if n = 'nada' then
      -- Volver a anotarla la pide otra vez, y es nueva: deshacerlo se la vuelve a llevar.
      perform pg_temp.pon(n, 'cronicas', '{tiroides}', 'null', 'c2-' || n);
      select x.* into v from public.pendientes x where x.estancia_id = pg_temp.e(n) and x.tipo = 'vpo' and x.estado = 'abierto';
      assert v.id is not null and not v.datos ?| array['al_deshacer', 'deshace', 'reabre', 'deshecho'], 'pedida de nuevo';
      perform pg_temp.deshaz(n, 'cronicas', 'c2-' || n);
      assert (select x.estado = 'cancelado' from public.pendientes x where x.id = v.id), 'se va otra vez';
    end if;
  end loop;
end $$;

-- Las vecinas (otro hospital y otro servicio del mismo) no ven ni tocan nada, ni con la clave de Ana.
do $$
declare q text; v jsonb; n text; foto jsonb;
begin
  select jsonb_agg(to_jsonb(x) order by x.id) into foto from (select s.*, p.alergias, p.sin_alergias_conocidas
    from public.estancias s join public.pacientes p on p.id = s.paciente_id where s.servicio_id = pg_temp.k('sa')) x;
  foreach n in array array['carla', 'dora'] loop
    perform pg_temp.soy(n);
    foreach q in array array['alergias', 'cronicas', 'anticoagulante'] loop
      v := pg_temp.falla(format('select pg_temp.pon(''p5'', %L, ''{}'', ''null'')', q));
      assert v ->> 'codigo' = 'P0002' and v ->> 'detalle' is null, n || v::text;
      v := pg_temp.falla(format('select pg_temp.deshaz(''p7'', %L, ''q7'')', q));
      assert v ->> 'codigo' = 'P0002' and v ->> 'detalle' is null, n || v::text;
    end loop;
    -- La misma clave en otro servicio es otra: no choca ni contesta lo de Ana.
    perform pg_temp.ingresa(n, 50);
    assert not (pg_temp.pon(n, 'alergias', '{Penicilina}', 'null', 'a1') ? 'repetido');
    assert pg_temp.falla(format('select pg_temp.deshaz(%L, ''alergias'', ''a5'')', n)) ->> 'codigo' = 'P0002';
  end loop;
  assert foto = (select jsonb_agg(to_jsonb(x) order by x.id) from (select s.*, p.alergias, p.sin_alergias_conocidas
    from public.estancias s join public.pacientes p on p.id = s.paciente_id where s.servicio_id = pg_temp.k('sa')) x), 'nada cambió';
end $$;

-- Ya egresó: lo dice con quién y cuándo, y no guarda.
do $$
declare v jsonb;
begin
  perform pg_temp.soy('beto');
  update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = pg_temp.k('p-beto'), cierre_nota = 'prueba'
   where estancia_id = pg_temp.e('p2') and estado = 'abierto';
  perform app.fn_egresar_censo(pg_temp.e('p2'), 'alta_voluntaria', 'propios_medios', null, 'resueltos');
  v := pg_temp.falla($q$select pg_temp.pon('p2', 'alergias', '{AINE}', 'null')$q$);
  assert v ->> 'codigo' = 'P0001' and v ->> 'pista' = 'egresado' and v #>> '{detalle,egreso,por,nombre}' = 'Beto Ficticia', v::text;
end $$;

rollback;
