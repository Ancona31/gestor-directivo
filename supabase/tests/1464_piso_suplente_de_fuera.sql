-- Pruebas de 1464: en Piso, el suplente de fuera se ofrece y se acepta como tratante solo en sus fechas. Al terminar
-- recibe el mismo trato que una baja: sus pacientes y pendientes siguen a la vista, con su nombre.
-- Dos hospitales («a» y «b»). El reloj no se mueve: se mueven las fechas de la ausencia alrededor de hoy.
begin;
\ir lib/dos_hospitales.sql

do $$
declare h text;
begin
  set local session_replication_role = replica;
  foreach h in array array['a', 'b'] loop
    delete from public.ausentismos where servicio_id = pg_temp.id_de(h);
  end loop;
  -- Entre estas dos zonas hay 25 horas: su día nunca es el mismo.
  update public.unidades set zona_horaria = 'Pacific/Kiritimati' where id = pg_temp.id_de('a');
  update public.unidades set zona_horaria = 'Pacific/Pago_Pago' where id = pg_temp.id_de('b');
  set local session_replication_role = origin;
end $$;

create temp table memoria (clave text primary key, id uuid) on commit drop;
grant all on memoria to authenticated;
create function pg_temp.m(c text) returns uuid language sql as $$ select id from memoria where clave = c $$;
create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_del_servicio(pg_temp.id_de(h)) $$;
create function pg_temp.vale(p uuid, h text) returns boolean language sql security definer as $$ select app.medico_tratante_valido(p, pg_temp.id_de(h)) $$;
create function pg_temp.error_de(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- La única ausencia del médico de base de ese servicio va del día `d` al `a`, contados desde hoy.
create function pg_temp.fechas(h text, d int, a int) returns void language sql as $$
  select app.fn_guardar_ausencia(pg_temp.m(h || '_aus'), pg_temp.id_de(h, 4),
    jsonb_build_object('desde', pg_temp.hoy(h) + d, 'hasta', pg_temp.hoy(h) + a), '{}',
    (select jsonb_build_object('desde', x.desde, 'hasta', x.hasta) from public.ausentismos x where x.id = pg_temp.m(h || '_aus'))) $$;
create function pg_temp.ingresar(nss text, medico uuid) returns uuid language sql as $$
  select (app.fn_ingresar_paciente(gen_random_uuid(), 'Paciente de Prueba 1464', 'consulta_externa', nss, '1M1985OR', 'S52.3',
    'Fractura en tres partes', p_medico_tratante_id => medico, p_lado => 'derecho', p_requiere_protocolo => false) ->> 'estancia_id')::uuid $$;
create function pg_temp.ofrece(lista jsonb, p uuid) returns boolean language sql as $$
  select exists (select from jsonb_array_elements(lista) x where (x ->> 'id')::uuid = p) $$;
-- Lo que «Carga por médico» suma, y los pacientes internados del servicio.
create function pg_temp.suma(c jsonb) returns bigint language sql as $$
  select (c ->> 'sin_tratante')::bigint + (c ->> 'temporales_sin_base')::bigint
       + (select coalesce(sum((x ->> 'pacientes')::bigint), 0) from jsonb_array_elements((c -> 'medicos') || (c -> 'ya_no_estan')) x) $$;
create function pg_temp.internados(h text) returns bigint language sql security definer as $$
  select count(*) from public.estancias e where e.servicio_id = pg_temp.id_de(h) and e.egreso_en is null $$;
-- Se ofrece, se acepta y se cuenta, todo a la vez. `lleva`: los pacientes que tiene.
create function pg_temp.comprobar(h text, p uuid, si boolean, lleva int, caso text) returns void language plpgsql as $$
declare c jsonb; r text;
begin
  perform pg_temp.entrar(h, 'jefe');
  c := app.carga_por_medico();
  assert pg_temp.vale(p, h) = si, caso || ': se acepta';
  -- Esta lista es también la de «¿Quién lo operó?» en la urgencia sin programar.
  assert pg_temp.ofrece(app.datos_para_ingreso() -> 'medicos', p) = si, caso || ': se ofrece al ingresar';
  assert pg_temp.ofrece(c -> 'medicos', p) = si, caso || ': se ofrece al reasignar';
  assert pg_temp.ofrece(c -> 'ya_no_estan', p) = (not si and lleva > 0), caso || ': aparte solo si lleva pacientes';
  assert coalesce((select (x ->> 'pacientes')::int from jsonb_array_elements((c -> 'medicos') || (c -> 'ya_no_estan')) x
                    where (x ->> 'id')::uuid = p), 0) = lleva, caso || ': su cuenta';
  assert pg_temp.suma(c) = pg_temp.internados(h), caso || ': el total cuadra';
  r := pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.m(h || '_otro'), p));
  assert r = case when si then 'ok' else '22023' end, caso || ': reasignar, ' || r;
  if si then perform app.fn_reasignar_medico_tratante(pg_temp.m(h || '_otro'), pg_temp.id_de(h, 4)); end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- En cada hospital: el suplente en su primer día, un paciente suyo con un pendiente y otro del médico de base.
do $$
declare h text; v jsonb;
begin
  assert pg_temp.hoy('a') > pg_temp.hoy('b'), 'los dos hospitales van en días distintos';
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    v := app.fn_guardar_ausencia(null, pg_temp.id_de(h, 4), jsonb_build_object('tipo', 'vacaciones', 'desde', pg_temp.hoy(h),
      'hasta', pg_temp.hoy(h) + 4, 'suplente', null, 'fuera', '{"nombre": "Dr. Prueba Fuera", "matricula": "99001464"}'::jsonb), '{}');
    insert into memoria values (h, (v ->> 'suplente')::uuid), (h || '_aus', (v ->> 'id')::uuid);
    perform pg_temp.entrar(h, 'residente');
    insert into memoria values (h || '_suyo', pg_temp.ingresar('9901464001', pg_temp.m(h))),
                               (h || '_otro', pg_temp.ingresar('9901464002', pg_temp.id_de(h, 4)));
    perform app.fn_crear_pendiente(pg_temp.m(h || '_suyo'), 'otro', 'Pendiente de prueba 1464');
  end loop;
end $$;

-- Antes, primero, en medio, último y después.
do $$
declare h text; s uuid; r text;
begin
  foreach h in array array['a', 'b'] loop
    s := pg_temp.m(h);
    perform pg_temp.comprobar(h, s, true, 1, 'primer día');
    perform pg_temp.fechas(h, 1, 5);
    perform pg_temp.comprobar(h, s, false, 1, 'un día antes');
    perform pg_temp.fechas(h, -2, 2);
    perform pg_temp.comprobar(h, s, true, 1, 'en medio');
    perform pg_temp.fechas(h, -4, 0);
    perform pg_temp.comprobar(h, s, true, 1, 'último día');
    perform pg_temp.fechas(h, -5, -1);
    perform pg_temp.comprobar(h, s, false, 1, 'un día después');
    perform pg_temp.entrar(h, 'residente');
    r := pg_temp.error_de(format('select pg_temp.ingresar(%L, %L)', '9901464003', s));
    assert r = '22023', 'fuera de sus fechas no se le ingresa a nadie: ' || r;
  end loop;
end $$;

-- El mismo día del calendario es «hoy» en un hospital y ya pasó en el otro: cuenta el de cada servicio.
do $$
declare d date := pg_temp.hoy('b');
begin
  perform pg_temp.entrar('b', 'jefe');
  perform pg_temp.fechas('b', -3, 0);
  perform pg_temp.entrar('a', 'jefe');
  perform pg_temp.fechas('a', -3 - (pg_temp.hoy('a') - d), d - pg_temp.hoy('a'));
  assert (select count(*) = 1 from public.ausentismos x where x.id = pg_temp.m('a_aus') and x.hasta = d), 'terminan el mismo día';
  perform pg_temp.comprobar('a', pg_temp.m('a'), false, 1, 'en el «a» ya pasó');
  perform pg_temp.comprobar('b', pg_temp.m('b'), true, 1, 'en el «b» es su último día');
  -- El de un hospital no vale en el otro.
  assert not pg_temp.vale(pg_temp.m('b'), 'a') and not pg_temp.vale(pg_temp.m('a'), 'b'), 'cada quien en su hospital';
  perform pg_temp.entrar('a', 'jefe');
  assert not pg_temp.ofrece(app.datos_para_ingreso() -> 'medicos', pg_temp.m('b'))
     and not pg_temp.ofrece((app.carga_por_medico() -> 'medicos') || (app.carga_por_medico() -> 'ya_no_estan'), pg_temp.m('b')), 'el vecino no se ve';
end $$;

-- Ya terminó: su paciente y su pendiente siguen, con su nombre; y el médico de base que se da de baja queda igual.
do $$
declare h text; s uuid; b uuid; f jsonb; quien uuid;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.entrar(h, 'jefe');
    perform pg_temp.fechas(h, -5, -1);
    s := pg_temp.m(h);
    b := app.fn_alta_medico_base('Dr. Prueba Baja', '88001464');
    perform app.fn_reasignar_medico_tratante(pg_temp.m(h || '_otro'), b);
    perform app.fn_baja_persona(b);
    foreach quien in array array[s, b] loop
      select x.fila into f from app.censo_filas(array[pg_temp.m(h || case quien when s then '_suyo' else '_otro' end)]) x;
      assert (f -> 'medico_tratante' ->> 'id')::uuid = quien and f -> 'medico_tratante' ->> 'nombre' = case quien when s then 'Dr. Prueba Fuera' else 'Dr. Prueba Baja' end,
        'sigue siendo su paciente y dice su nombre';
      assert pg_temp.ofrece(app.carga_por_medico() -> 'ya_no_estan', quien) and not pg_temp.ofrece(app.carga_por_medico() -> 'medicos', quien), 'el mismo trato en la carga';
    end loop;
    assert pg_temp.suma(app.carga_por_medico()) = pg_temp.internados(h), 'el total cuadra';
    perform pg_temp.entrar(h, 'residente');
    f := app.pendientes_del_servicio();
    assert exists (select from jsonb_array_elements(f -> 'pacientes') x
                    where (x ->> 'estancia_id')::uuid = pg_temp.m(h || '_suyo') and (x ->> 'tratante_id')::uuid = s)
       and f -> 'pedidos' @> jsonb_build_array(jsonb_build_object('estancia_id', pg_temp.m(h || '_suyo'), 'descripcion', 'Pendiente de prueba 1464')), 'su pendiente sigue abierto en la lista';
    -- El jefe lo reasigna y deja de aparecer.
    perform pg_temp.entrar(h, 'jefe');
    perform app.fn_reasignar_medico_tratante(pg_temp.m(h || '_suyo'), pg_temp.id_de(h, 4));
    assert not pg_temp.ofrece(app.carga_por_medico() -> 'ya_no_estan', s), 'sin pacientes ya no aparece';
    assert pg_temp.error_de(format('select app.fn_reasignar_medico_tratante(%L, %L)', pg_temp.m(h || '_suyo'), s)) = '22023', 'ni se le regresan';
  end loop;
end $$;

-- Tras una cirugía: quien operó y ya terminó no queda como tratante; en sus fechas, sí.
reset role;
do $$
declare c public.cirugias; s uuid := pg_temp.m('a');
begin
  select * into c from public.cirugias x where x.servicio_id = pg_temp.id_de('a') limit 1;
  c.solicitante_id := null;
  c.cirujano_id := s;
  assert app.tratante_tras_cirugia(c) is null, 'ya terminó';
  update public.ausentismos set hasta = pg_temp.hoy('a') where id = pg_temp.m('a_aus');
  assert app.tratante_tras_cirugia(c) = s, 'en su último día';
end $$;

-- Atención a pacientes: el paciente elige y se le acepta solo a quien está; lo que ya había pedido con él se sigue leyendo.
create function pg_temp.canal(h text) returns bytea language sql as $$ select sha256(convert_to('canal 1464 ' || h, 'UTF8')) $$;
-- Un comprobante de incapacidad con ese médico: «listo», o el código del error.
create function pg_temp.comprobante(h text, persona uuid, medico uuid, id uuid) returns text language plpgsql as $$
begin
  return app.atencion_comprobante(pg_temp.canal(h), persona, 'st2', medico, null, null, null, null, id, sha256(convert_to(id::text, 'UTF8')), 1) ->> 'estado';
exception when others then
  return sqlstate;
end $$;
do $$
declare
  h text; s uuid; otro uuid; persona uuid; persona_2 uuid; c uuid; v jsonb;
begin
  set local session_replication_role = replica;
  delete from privado.atencion_enlaces where servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'));
  set local session_replication_role = origin;
  insert into privado.atencion_enlaces (id, unidad_id, servicio_id, token_hash, version_clave)
  select gen_random_uuid(), x.unidad_id, x.id, pg_temp.canal(l), 1 from unnest(array['a', 'b']) l join public.servicios x on x.id = pg_temp.id_de(l);
  foreach h in array array['a', 'b'] loop
    s := pg_temp.m(h);
    otro := pg_temp.m(case h when 'a' then 'b' else 'a' end);
    persona := (app.atencion_entrar(pg_temp.canal(h), 'Prueba Gaviota Uno', '1234567890', 'XAAX900101HYNXXX0' || app.digito_verificador_curp('XAAX900101HYNXXX0'), '10.0.0.1') ->> 'persona')::uuid;
    persona_2 := (app.atencion_entrar(pg_temp.canal(h), 'Prueba Gaviota Dos', '1234567891', 'XABX900101HYNXXX0' || app.digito_verificador_curp('XABX900101HYNXXX0'), '10.0.0.1') ->> 'persona')::uuid;
    update public.atencion_personas set telefono = '9990000000' where id in (persona, persona_2);
    c := gen_random_uuid();

    -- En su último día, sale y se acepta. El del otro hospital, ninguna de las dos.
    update public.ausentismos set desde = pg_temp.hoy(h) - 4, hasta = pg_temp.hoy(h) where id = pg_temp.m(h || '_aus');
    v := app.atencion_inicio(pg_temp.canal(h), persona);
    assert pg_temp.ofrece(v -> 'medicos', s) and pg_temp.ofrece(v -> 'medicos', pg_temp.id_de(h, 4)), h || ': vigente, sale con los de base';
    assert not pg_temp.ofrece(v -> 'medicos', otro) and pg_temp.comprobante(h, persona, otro, gen_random_uuid()) = '22023', h || ': el del otro hospital, no';
    assert pg_temp.comprobante(h, persona, s, c) = 'listo', h || ': vigente, se acepta';

    -- Terminó: ni sale ni se acepta. El de base sigue.
    update public.ausentismos set desde = pg_temp.hoy(h) - 5, hasta = pg_temp.hoy(h) - 1 where id = pg_temp.m(h || '_aus');
    v := app.atencion_inicio(pg_temp.canal(h), persona);
    assert not pg_temp.ofrece(v -> 'medicos', s) and pg_temp.ofrece(v -> 'medicos', pg_temp.id_de(h, 4)), h || ': terminado, no sale';
    assert pg_temp.comprobante(h, persona_2, s, gen_random_uuid()) = '22023', h || ': terminado, no se acepta en un comprobante';
    assert pg_temp.error_de(format('select app.atencion_queja(%L, %L, %L, %L, %L)', pg_temp.canal(h), persona_2, s, 'Queja de prueba', pg_temp.hoy(h))) = '22023',
      h || ': ni en una queja';
    assert pg_temp.comprobante(h, persona_2, pg_temp.id_de(h, 4), gen_random_uuid()) = 'listo', h || ': el de base, sí';
    -- Lo ofrecido es justo lo que se acepta.
    assert not exists (select from public.personal x where x.servicio_id in (pg_temp.id_de('a'), pg_temp.id_de('b'))
                         and pg_temp.ofrece(v -> 'medicos', x.id) <> app.medico_tratante_valido(x.id, pg_temp.id_de(h))), h || ': la lista y lo aceptado coinciden';

    -- El comprobante de antes conserva a su médico.
    assert v -> 'comprobantes' -> 0 ->> 'medico' = s::text, h || ': sigue en lo suyo';
    assert app.atencion_documento(sha256(convert_to(c::text, 'UTF8')), '10.0.0.1') -> 'documento' ->> 'medico' = 'Dr. Prueba Fuera', h || ': su nombre se sigue leyendo';
  end loop;
end $$;
rollback;
