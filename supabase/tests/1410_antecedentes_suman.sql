-- 1410 · Alergias, crónicas y anticoagulante no se pisan: agregar suma, quitar confirma la lista que hay, y «Deshacer»
-- regresa solo lo propio. Con el interruptor encendido y apagado. Dos hospitales y otro servicio del mismo hospital: la
-- vecina no ve ni toca nada. La concurrencia real está en 1410_antecedentes_a_la_vez.sh. Todo inventado.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1410-' || n)::uuid $$;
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
  (pg_temp.k('sa'), pg_temp.k('ua'), 'Ortopedia', 'g1410-a'), (pg_temp.k('sd'), pg_temp.k('ua'), 'Cirugía', 'g1410-d'),
  (pg_temp.k('sb'), pg_temp.k('ub'), 'Ortopedia', 'g1410-b');
insert into public.configuracion_servicio (servicio_id, unidad_id)
  select id, unidad_id from public.servicios where clave like 'g1410-%';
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
create function pg_temp.pon(p text, preg text, r text[], visto text, clave text default null, conf text[] default null)
returns jsonb language sql as $$
  select app.fn_contestar_antecedente(pg_temp.e(p), preg, r, jsonb_build_object(preg, visto::jsonb),
    case when clave is not null then pg_temp.k(clave) end, conf) $$;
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
create function pg_temp.deshaz(p text, preg text, de text, quedo text[], antes text[], clave text default null)
returns jsonb language sql as $$
  select app.fn_deshacer_antecedente(pg_temp.e(p), preg, pg_temp.k(de), quedo, antes,
    case when clave is not null then pg_temp.k(clave) end) $$;
do $$
declare r jsonb; v jsonb; q text;
begin
  -- «Ninguna» sobre «Sin preguntar»: vuelve a «Sin preguntar» y su pregunta se abre, una sola vez.
  perform pg_temp.soy('ana');
  foreach q in array array['alergias', 'cronicas', 'anticoagulante'] loop
    perform pg_temp.pon('p4', q, '{}', 'null', 'u-' || q);
    assert pg_temp.hay('p4', q) = '[]' and not pg_temp.abierta('p4', 'preguntar_' || q);
    r := pg_temp.deshaz('p4', q, 'u-' || q, '{}', '{}', 'd-' || q);
    r := pg_temp.deshaz('p4', q, 'u-' || q, '{}', '{}', 'd-' || q);
    assert (r ->> 'repetido')::boolean and pg_temp.hay('p4', q) is null and pg_temp.abierta('p4', 'preguntar_' || q), q;
  end loop;
  -- Otra persona agregó en medio: se quita solo lo propio.
  perform pg_temp.pon('p5', 'alergias', '{Penicilina,Otra}', 'null', 'a5');
  assert exists (select from public.pendientes x where x.estancia_id = pg_temp.e('p5') and x.estado = 'abierto'
                  and x.descripcion = 'Especificar la alergia «otra»');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p5', 'alergias', '{Látex}', 'null', 'b5');
  assert pg_temp.falla($q$select pg_temp.deshaz('p5', 'alergias', 'a5', '{Penicilina,Otra}', '{}')$q$) ->> 'codigo' = 'P0002',
         'solo deshace quien lo guardó';
  perform pg_temp.soy('ana');
  perform pg_temp.deshaz('p5', 'alergias', 'a5', '{Penicilina,Otra}', '{}');
  assert pg_temp.hay('p5', 'alergias') = '["Látex"]' and not pg_temp.abierta('p5', 'preguntar_alergias');
  assert not exists (select from public.pendientes x where x.estancia_id = pg_temp.e('p5') and x.estado = 'abierto'
                      and x.descripcion = 'Especificar la alergia «otra»'), 'su pendiente se va con ella';
  -- Otra persona anotó LO MISMO en medio: ya no se quita. Y quien lo repitió tampoco puede quitarlo.
  perform pg_temp.pon('p6', 'alergias', '{Penicilina}', 'null', 'a6');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p6', 'alergias', '{Penicilina}', 'null', 'b6');
  assert pg_temp.falla($q$select pg_temp.deshaz('p6', 'alergias', 'b6', '{Penicilina}', '{}')$q$) ->> 'mensaje' ~ 'también lo anotó';
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p6', 'alergias', 'a6', '{Penicilina}', '{}')$q$) ->> 'mensaje' ~ 'también lo anotó';
  assert pg_temp.hay('p6', 'alergias') = '["Penicilina"]';
  -- «Ninguna» y otra agrega: deshacer no borra lo agregado.
  perform pg_temp.pon('p7', 'alergias', '{}', 'null', 'a7');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p7', 'alergias', '{Sulfas}', '[]', 'b7');
  perform pg_temp.soy('ana');
  v := pg_temp.falla($q$select pg_temp.deshaz('p7', 'alergias', 'a7', '{}', '{}')$q$);
  assert v ->> 'pista' = 'dato_cambio' and v #> '{detalle,datos,0,ahora}' = '["Sulfas"]' and pg_temp.hay('p7', 'alergias') = '["Sulfas"]';
  -- Quitar y deshacer: vuelve.
  perform pg_temp.pon('p7', 'alergias', '{}', '["Sulfas"]', 'q7', '{Sulfas}');
  perform pg_temp.deshaz('p7', 'alergias', 'q7', '{}', '{Sulfas}');
  assert pg_temp.hay('p7', 'alergias') = '["Sulfas"]';
  -- Anticoagulante: si otra persona lo cambió, no se toca.
  perform pg_temp.pon('p7', 'anticoagulante', '{Apixabán}', 'null', 'c7');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p7', 'anticoagulante', '{Warfarina}', '["Apixabán"]', 'd7');
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p7', 'anticoagulante', 'c7', '{Apixabán}', '{}')$q$) ->> 'pista' = 'dato_cambio';
  assert pg_temp.hay('p7', 'anticoagulante') = '["Warfarina"]';
end $$;

-- Paciente conocido con alergias y la pregunta abierta: confirmar la misma lista la cierra; deshacer la abre.
do $$
begin
  perform pg_temp.soy('ana');
  update public.pacientes set alergias = '{AINE}' where id = (select paciente_id from public.estancias where id = pg_temp.e('p8'));
  perform pg_temp.pon('p8', 'alergias', '{AINE}', '["AINE"]', 'a8');
  assert not pg_temp.abierta('p8', 'preguntar_alergias') and pg_temp.hay('p8', 'alergias') = '["AINE"]';
  perform pg_temp.deshaz('p8', 'alergias', 'a8', '{AINE}', '{AINE}');
  assert pg_temp.abierta('p8', 'preguntar_alergias') and pg_temp.hay('p8', 'alergias') = '["AINE"]';
  -- «Otra» con su detalle escrito: quitarla no truena y deshacer lo regresa.
  perform pg_temp.pon('p8', 'cronicas', '{otra}', 'null');
  update public.estancias set comorbilidad_otra = 'EPOC' where id = pg_temp.e('p8');
  perform pg_temp.pon('p8', 'cronicas', '{}', '["otra"]', 'o8', '{otra}');
  assert (select comorbilidad_otra is null and comorbilidades = '{}' from public.estancias where id = pg_temp.e('p8'));
  perform pg_temp.deshaz('p8', 'cronicas', 'o8', '{}', '{otra}');
  assert (select comorbilidad_otra = 'EPOC' and comorbilidades = '{otra}' from public.estancias where id = pg_temp.e('p8'));
end $$;

-- Apagado: guarda como antes de la fase 1 (la última lista queda). «Deshacer» protege igual.
do $$
begin
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', false);
  perform pg_temp.soy('ana');
  perform pg_temp.pon('p9', 'alergias', '{Penicilina}', 'null', 'a9');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p9', 'alergias', '{Látex}', 'null', 'b9');
  assert pg_temp.hay('p9', 'alergias') = '["Látex"]', 'apagado: como antes';
  perform pg_temp.soy('ana');
  assert pg_temp.falla($q$select pg_temp.deshaz('p9', 'alergias', 'a9', '{Penicilina}', '{}')$q$) ->> 'pista' = 'dato_cambio';
  assert pg_temp.hay('p9', 'alergias') = '["Látex"]', 'deshacer no borra lo de Beto';
  perform pg_temp.pon('p9', 'anticoagulante', '{Apixabán}', 'null', 'c9');
  perform pg_temp.soy('beto');
  perform pg_temp.pon('p9', 'anticoagulante', '{}', 'null', 'd9');
  assert pg_temp.hay('p9', 'anticoagulante') = '[]';
  perform app.proteger_guardados(pg_temp.k('sa'), 'piso', true);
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
      v := pg_temp.falla(format('select pg_temp.deshaz(''p7'', %L, ''q7'', ''{}'', ''{}'')', q));
      assert v ->> 'codigo' = 'P0002' and v ->> 'detalle' is null, n || v::text;
    end loop;
    -- La misma clave en otro servicio es otra: no choca ni contesta lo de Ana.
    perform pg_temp.ingresa(n, 50);
    assert not (pg_temp.pon(n, 'alergias', '{Penicilina}', 'null', 'a1') ? 'repetido');
    assert pg_temp.falla(format('select pg_temp.deshaz(%L, ''alergias'', ''a5'', ''{Penicilina}'', ''{}'')', n)) ->> 'codigo' = 'P0002';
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
