-- 1528 · Una suspendida no se repite ni se queda abierta cuando ya se operó. Dos hospitales: Ana (jefa) y Beto (suplente) en A;
-- Carla (jefa) en B, la vecina. Todo ficticio.
--  1. Forma y permisos. 2. Al ingresar se ofrece y se liga; no se crea otra. 3. De qué lado es.
--  4. La urgencia operada la cierra; la suspensión no se edita. 5. Cuándo no. 6. «Deshacer» y repetir. 7. Material.
--  8. «Anular cierre». 9. Ya no se deshace. 10. Donde se lee. 11. La vecina.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/programar_por_hora.sql
\ir lib/egreso_con_cirugia.sql

-- Una suspendida: internada (con su estancia) o de consulta externa (sin ella).
create function pg_temp.suspendida(n text, p_texto text, h text default 'a', p_cie9 text default '79.35', p_cie10 text default 'S72.0',
                                   p_origen text default 'piso', p_lado text default null) returns uuid language plpgsql as $$
declare e public.estancias; c uuid;
begin
  if not exists (select from t where t.n = 'e-' || suspendida.n) then
    perform pg_temp.interna(n, h);
  end if;
  perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
  select * into e from public.estancias where id = pg_temp.t('e-' || n);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                               diagnostico_cie10, diagnostico_texto, lado, estado)
    values (e.unidad_id, e.servicio_id, e.paciente_id, case when p_origen = 'piso' then e.id end, p_origen::public.origen_cirugia, p_cie9, p_texto, p_cie10,
            'Fractura ficticia', p_lado::public.lado_diagnostico, 'programada') returning id into c;
  perform app.fn_suspender(c, 'suspendida', 'falta_insumos', 'No llegó la caja');
  return pg_temp.guardar('c-' || n, c);
end $$;
create function pg_temp.urgencia(n text, p_texto text, p_cie9 text default '79.35', p_cie10 text default 'S72.0', h text default 'a',
                                 p_material jsonb default null) returns uuid language plpgsql as $$
declare u uuid;
begin
  perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
  u := app.fn_solicitar_urgencia(jsonb_build_object('estancia_id', pg_temp.t('e-' || n)), jsonb_strip_nulls(jsonb_build_object(
         'diagnostico_cie10', p_cie10, 'diagnostico_texto', 'Fractura ficticia', 'procedimiento_cie9', p_cie9, 'procedimiento_texto', p_texto,
         'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.k(case h when 'a' then 'p-beto' else 'p-carla' end),
         'entrada_en', now() - interval '3 hours', 'material', p_material)), gen_random_uuid());
  delete from t where t.n = 'u-' || urgencia.n;
  -- Lo de esta prueba pasa todo en un instante: la suspensión fue ayer.
  return pg_temp.guardar('u-' || n, u);
end $$;
create function pg_temp.cierra(n text, mas jsonb default '{}', p_clave uuid default null) returns jsonb language sql as $$
  select app.fn_cerrar_cirugia(pg_temp.t('u-' || n), jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', now() - interval '3 hours', 'salida', now() - interval '1 minute', 'mayor', true, 'herida', 'limpia', 'material', '[]'::jsonb,
    'sale', 'prealta') || mas, 'mano', p_clave) $$;
create function pg_temp.hace(n text, dias integer default 1) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.cirugia_suspensiones set registrada_en = registrada_en - make_interval(days => dias) where cirugia_id = pg_temp.t('c-' || n);
  set local session_replication_role = origin;
end $$;
create function pg_temp.como_esta(n text) returns text language sql as $$
  select concat_ws('|', c.estado, c.veces_suspendida, case when s.resuelta_en is null then 'abierta' else 'cerrada' end,
                   case when s.operada_en_id = pg_temp.t('u-' || n) then 'operada' when s.operada_en_id is not null then 'otra' end)
    from public.cirugias c join public.cirugia_suspensiones s on s.cirugia_id = c.id where c.id = pg_temp.t('c-' || n) $$;
create function pg_temp.en_suspendidas(n text) returns boolean language sql as $$
  select app.cola_suspendidas() @> jsonb_build_array(jsonb_build_object('cirugia_id', pg_temp.t('c-' || n))) $$;
create function pg_temp.cirugias(n text) returns integer language sql as $$
  select count(*)::integer from public.cirugias c join public.estancias e on e.paciente_id = c.paciente_id where e.id = pg_temp.t('e-' || n) $$;
create function pg_temp.pide(n text, p_nombre text, suelto boolean default false, h text default 'a', p_en timestamptz default now() - interval '1 day') returns void language sql as $$
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, creado_en, solicitada_en, solicitada_por)
  select e.unidad_id, e.servicio_id, 'piso', case when not suelto then pg_temp.t('c-' || n) end, e.id, p_nombre, 'solicitado', p_en, p_en, pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end)
    from public.estancias e where e.id = pg_temp.t('e-' || n) $$;
-- «nombre|estado|vivo o cancelado» de cada pedido suyo.
create function pg_temp.pedidos(n text) returns text language sql as $$
  select coalesce(string_agg(concat_ws('|', m.nombre, m.estado, case when m.anulada_en is null then 'vivo' else 'cancelado' end), ' # ' order by m.nombre), '-')
    from public.solicitudes_material m where m.cirugia_id = pg_temp.t('c-' || n) $$;
create function pg_temp.pendientes(n text, p_tipo text) returns integer language sql as $$
  select count(*)::integer from public.pendientes p where p.estancia_id = pg_temp.t('e-' || n) and p.tipo::text = p_tipo and p.estado = 'abierto' $$;

-- ── 1. Forma ─────────────────────────────────────────────────────────────────────────────────────
do $$
declare f text; quien text;
begin
  foreach f in array array['app.lado_de_cirugia(public.cirugias)', 'app.suspendida_que_se_opero(public.cirugias)', 'app.suspendida_operada_json(public.cirugias)',
      'app.suspendida_ya_operada(public.cirugias, uuid)', 'app.suspendida_operada_regresa(public.cirugias, boolean)',
      'app.suspension_operada_el(public.cirugia_suspensiones)', 'app.exigir_sin_suspendida(public.estancias, text, text)'] loop
    foreach quien in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_function_privilege(quien, f, 'execute'), quien || ' ' || f;
    end loop;
  end loop;
  assert has_function_privilege('authenticated', 'app.fn_deshacer_suspendida_operada(uuid)', 'execute')
     and not has_function_privilege('anon', 'app.fn_deshacer_suspendida_operada(uuid)', 'execute');
end $$;

-- ── 2. Al ingresar ───────────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb; h text; v_nss text; e uuid; c uuid;
begin
  foreach h in array array['a', 'b'] loop
    c := pg_temp.externa(h, case h when 'a' then 7 else 8 end, '79.35', 'Clavo de fémur derecho');
    v_nss := '980146000' || case h when 'a' then 7 else 8 end;
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    assert app.cirugias_ligables(v_nss, '1M1990OR') = '[]', 'en la cola no se liga, como antes';
    update public.cirugias set estado = 'programada' where id = c;
    perform app.fn_suspender(c, 'suspendida', 'falta_insumos');
    r := app.cirugias_ligables(v_nss, '1M1990OR');
    assert jsonb_array_length(r) = 1 and r #>> '{0,cirugia_id}' = c::text and r #>> '{0,para}' = 'operarse' and r #>> '{0,estado}' = 'suspendida'
       and r #> '{0,programada}' = 'null' and r #>> '{0,suspendida,causa}' = 'Falta de insumos'
       and r #>> '{0,suspendida,fecha}' = app.hoy_de_la_unidad(pg_temp.k('u' || h))::text and r #> '{0,suspendida,falta_material}' = 'false', r::text;
    -- Lo llevaba y no está pedido: el ingreso lo vuelve a preguntar; pedido, no.
    update public.cirugias set requiere_material = true where id = c;
    assert app.cirugias_ligables(v_nss, '1M1990OR') #> '{0,suspendida,falta_material}' = 'true';
    insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, nombre, estado, solicitada_por)
      values (pg_temp.k('u' || h), pg_temp.k('s' || h), 'externa', c, 'Clavo ficticio', 'solicitado', pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end));
    assert app.cirugias_ligables(v_nss, '1M1990OR') #> '{0,suspendida,falta_material}' = 'false';
    r := app.cirugias_ligables(v_nss, '1M1990OR');
    -- La vecina no la ve.
    perform pg_temp.soy(case h when 'a' then 'carla' else 'ana' end);
    assert app.cirugias_ligables(v_nss, '1M1990OR') = '[]';
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Externa Ficticia', p_via_ingreso => 'consulta_externa',
      p_nss => v_nss, p_agregado => '1M1990OR', p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura ficticia Garden IV', p_lado => 'derecho',
      p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
    perform pg_temp.guardar('e-liga' || h, e);
    perform pg_temp.guardar('c-liga' || h, c);
    perform pg_temp.guardar('u-liga' || h, gen_random_uuid());
    r := app.fn_ligar_cirugia(e, c, (r #>> '{0,version}')::integer);
    assert not (r ->> 'repetido')::boolean and r ->> 'estado_paciente' <> 'programado' and r -> 'programada' = 'null', r::text;
    assert pg_temp.como_esta('liga' || h) = 'suspendida|1|abierta' and pg_temp.en_suspendidas('liga' || h) and pg_temp.cirugias('liga' || h) = 1;
    assert not app.cola_piso() @> jsonb_build_array(jsonb_build_object('estancia_id', e)), 'no sale también en Piso';
    -- Programar por el paciente no crea otra, por ninguna vía.
    assert pg_temp.falla(format('select app.exigir_sin_suspendida(e) from public.estancias e where id = %L', e)) ->> 'pista' = 'suspendida';
    assert pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''79.35'', ''Clavo de fémur'')', e)) ->> 'pista' = 'suspendida',
      pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''79.35'', ''Clavo de fémur'')', e))::text;
    assert pg_temp.cirugias('liga' || h) = 1;
    -- Se reprograma esa misma.
    perform app.fn_programar_directo(e, gen_random_uuid());
    assert pg_temp.falla(format('select app.fn_ms_programar(''estancia'', %L, %L, %L, ''matutino'', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true)',
      e, pg_temp.t('propia-' || h), pg_temp.dia('u' || h))) ->> 'pista' = 'suspendida';
    r := app.fn_ms_reprogramar(c, pg_temp.t('propia-' || h), pg_temp.dia('u' || h), 'matutino', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true);
    assert pg_temp.como_esta('liga' || h) = 'programada|1|cerrada' and pg_temp.cirugias('liga' || h) = 1, r::text;
    perform app.exigir_sin_suspendida(x) from public.estancias x where x.id = e;
  end loop;
end $$;
-- La segunda persona del hospital B.
insert into auth.users (id, is_anonymous) values (pg_temp.k('dani'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dani'), pg_temp.k('ub'), pg_temp.k('sb'), 'medico_base', 'Dani', pg_temp.k('dani'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values (pg_temp.k('p-dani'), pg_temp.k('ub'), pg_temp.k('sb'), '814600003');
insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
  values (pg_temp.k('ub'), pg_temp.k('sb'), pg_temp.k('p-dani'), current_date - 2, current_date + 30);
-- ¿Requiere material? Lo que dicen el paciente y su cirugía.
create function pg_temp.dicen(e uuid, c uuid) returns text language sql as $$
  select concat_ws('|', case x.requiere_material when true then 'sí' when false then 'no' else '-' end, case when y.requiere_material then 'sí' else 'no' end)
    from public.estancias x, public.cirugias y where x.id = e and y.id = c $$;
-- Entra por cualquier vía: se liga la misma. Si se deja pendiente, no se liga, y programar lo mismo no crea otra.
do $$
declare v_no text; r jsonb; h text; v text; v_nss text; e uuid; c uuid; n integer := 10; x public.estancias;
begin
  foreach h in array array['a', 'b'] loop
    foreach v in array array['urgencias', 'otro_servicio', 'consulta_externa', 'posquirurgico'] loop
      n := n + 1;
      c := pg_temp.externa(h, 9, '79.35', 'Clavo de fémur derecho');
      v_nss := '98014601' || n;
      update public.pacientes p set nss = v_nss from public.cirugias y where y.paciente_id = p.id and y.id = c;
      perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
      update public.cirugias set estado = 'programada' where id = c;
      perform app.fn_suspender(c, 'suspendida', 'falta_insumos');
      r := app.cirugias_ligables(v_nss, '1M1990OR');
      assert r #>> '{0,cirugia_id}' = c::text and r #>> '{0,suspendida,lado}' = 'derecho', v || r::text;
      e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Externa Ficticia', p_via_ingreso => v::public.via_ingreso,
        p_via_ingreso_detalle => case when v = 'otro_servicio' then 'Medicina interna' end,
        p_nss => v_nss, p_agregado => '1M1990OR', p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura ficticia Garden IV', p_lado => 'derecho',
        p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false, p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
      select * into x from public.estancias where id = e;
      assert (select estancia_id is null from public.cirugias where id = c), v || ': no se liga sola';
      -- Lo mismo no nace otra vez; otra operación, el otro lado o la de otro paciente, sí.
      assert pg_temp.falla(format('select app.exigir_sin_suspendida(y, ''79.35'', ''Clavo de fémur'') from public.estancias y where id = %L', e)) ->> 'pista' = 'suspendida', v;
      assert pg_temp.falla(format('select app.exigir_sin_suspendida(y) from public.estancias y where id = %L', e)) ->> 'pista' = 'suspendida', v;
      assert pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''79.35'', ''Clavo de fémur'')', e)) ->> 'pista' = 'suspendida', v;
      perform app.exigir_sin_suspendida(x, '81.51', 'Prótesis de cadera derecha');
      perform app.exigir_sin_suspendida(x, '79.35', 'Clavo de fémur izquierdo');
      assert (select count(*) from public.cirugias y where y.paciente_id = x.paciente_id) = 1, v;
      -- Reprogramada sin ligarla, o de vuelta en la cola, tampoco nace otra igual.
      begin
        r := app.fn_ms_reprogramar(c, pg_temp.t('propia-' || h), pg_temp.dia('u' || h), 'vespertino', 1::smallint, false, 60, p_sin_protocolo => true, p_festivo_ok => true);
        assert (select estancia_id is null and estado = 'programada' from public.cirugias where id = c), v;
        assert pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''79.35'', ''Clavo de fémur'')', e)) ->> 'pista' = 'estado', v;
        perform app.exigir_sin_suspendida(x, '81.51', 'Prótesis de cadera derecha');
        update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'suspendida' where cirugia_id = c;
        update public.cirugias set estado = 'en_cola', programacion_actual_id = null where id = c;
        assert pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''79.35'', ''Clavo de fémur'')', e)) ->> 'pista' = 'estado', v;
        raise exception 'como estaba' using errcode = 'YY001';
      exception when sqlstate 'YY001' then null;
      end;
      -- La vecina no la liga.
      perform pg_temp.soy(case h when 'a' then 'carla' else 'ana' end);
      assert pg_temp.falla(format('select app.fn_ligar_cirugia(%L, %L)', e, c)) ->> 'codigo' = 'P0002', v;
      perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
      r := app.fn_ligar_cirugia(e, c, (select version from public.cirugias where id = c));
      assert r ->> 'estado_paciente' = x.estado::text and not (r ->> 'repetido')::boolean, v || r::text;
      assert (select y.estado || '|' || (y.estancia_id = e) from public.cirugias y where id = c) = 'suspendida|true'
         and app.cola_suspendidas() @> jsonb_build_array(jsonb_build_object('cirugia_id', c)), v;
      assert pg_temp.falla(format('select app.fn_mesa_completar_codigo(''estancia'', %L, ''81.51'', ''Prótesis'')', e)) ->> 'pista' = 'suspendida', v;
      -- Lo llevaba y no está pedido: el «No» del ingreso se guarda en el paciente, contra lo que se vio y con su clave, y luego en ella.
      v_no := format('select app.fn_requiere_material(%L, false, ''{"material": null}'', %L)', e, gen_random_uuid());
      begin
        update public.cirugias set requiere_material = true where id = c;
        for i in 1..2 loop  -- la segunda, porque se perdió la respuesta
          execute v_no;
          perform app.fn_material_no_requiere(e, '{"requiere_material": true}');
          assert pg_temp.dicen(e, c) = 'no|no', v || ' vuelta ' || i || ': ' || pg_temp.dicen(e, c);
        end loop;
        raise exception 'como estaba' using errcode = 'YY001';
      exception when sqlstate 'YY001' then null;
      end;
      -- El primer intento lo guardó sin haberla ligado: el que ya la liga repite la misma clave y no choca.
      begin
        update public.cirugias set requiere_material = true, estancia_id = null where id = c;
        execute v_no;
        assert pg_temp.dicen(e, c) = 'no|sí', v;
        perform app.fn_ligar_cirugia(e, c);
        execute v_no;
        perform app.fn_material_no_requiere(e, '{"requiere_material": true}');
        assert pg_temp.dicen(e, c) = 'no|no', v;
        raise exception 'como estaba' using errcode = 'YY001';
      exception when sqlstate 'YY001' then null;
      end;
      -- Otra persona lo cambió a «Sí» antes del reintento: se dice qué hay y no se pisa.
      begin
        update public.cirugias set requiere_material = true where id = c;
        execute v_no;
        perform pg_temp.soy(case h when 'a' then 'beto' else 'dani' end);
        perform app.fn_requiere_material(e, true, '{"material": false}', gen_random_uuid());
        perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
        assert pg_temp.choque(v_no) = 'material|true|' || case h when 'a' then 'Beto' else 'Dani' end, v || pg_temp.choque(v_no);
        assert pg_temp.dicen(e, c) = 'sí|sí', v;
        raise exception 'como estaba' using errcode = 'YY001';
      exception when sqlstate 'YY001' then null;
      end;
      perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
      assert (select count(*) from public.cirugias y where y.paciente_id = x.paciente_id) = 1, v;
    end loop;
  end loop;
end $$;
-- Egresó con ella: ya no se ofrece.
do $$
declare e uuid; v_nss text;
begin
  perform pg_temp.suspendida('fuera', 'Clavo de fémur derecho');
  e := pg_temp.t('e-fuera');
  perform pg_temp.egresa(e, 'no_quiere');
  select p.nss into v_nss from public.pacientes p join public.estancias x on x.paciente_id = p.id where x.id = e;
  assert app.cirugias_ligables(v_nss, '1M1990OR') = '[]';
end $$;

-- ── 3. De qué lado es ────────────────────────────────────────────────────────────────────────────
do $$
declare x record; c public.cirugias; r text;
begin
  perform pg_temp.interna('lados');
  update public.estancias set lado = 'izquierdo', diagnostico_cie10 = 'S72.0' where id = pg_temp.t('e-lados');
  for x in select * from (values
      (null::text, 'Clavo de fémur derecho', 'S72.1', 'derecho'), (null, 'Clavo de fémur izq.', 'S72.1', 'izquierdo'),
      (null, 'Clavo de fémur', 'S72.1', null), ('derecho', 'Clavo de fémur', 'S72.1', 'derecho'),
      ('derecho', 'Clavo de fémur izquierdo', 'S72.1', null),
      (null, 'Clavo de fémur', 'S72.0', 'izquierdo'), (null, 'Clavo de fémur derecho', 'S72.0', null),
      (null, 'Clavo bilateral', 'S72.1', 'bilateral'), (null, 'Apendicectomía', 'K35.8', 'no_aplica')) v (lado, texto, cie10, espera) loop
    select * into c from public.cirugias limit 1;
    c.lado := x.lado; c.procedimiento_planeado_texto := x.texto; c.diagnostico_cie10 := x.cie10; c.diagnostico_texto := 'Ficticia';
    c.fue_la_planeada := null; c.estancia_id := pg_temp.t('e-lados'); c.servicio_id := pg_temp.k('sa');
    r := app.lado_de_cirugia(c);
    assert r is not distinct from x.espera, format('%s / %s / %s: %s', x.lado, x.texto, x.cie10, r);
  end loop;
end $$;

-- ── 4, 6 y 11. Se cierra, se deshace; en los dos hospitales ──────────────────────────────────────
do $$
declare r jsonb; h text; antes jsonb; ahora jsonb; v_clave uuid; u uuid; p public.atencion_personas;
begin
  foreach h in array array['a', 'b'] loop
    perform pg_temp.suspendida('op' || h, 'Clavo de fémur derecho', h);
    perform pg_temp.hace('op' || h);
    select to_jsonb(s) - '{resuelta_en,operada_en_id,version,actualizado_en}'::text[] into antes from public.cirugia_suspensiones s where s.cirugia_id = pg_temp.t('c-op' || h);
    u := pg_temp.urgencia('op' || h, 'Enclavado femoral der.', h => h);
    assert pg_temp.en_suspendidas('op' || h), 'mientras no se opere, sigue pendiente';
    v_clave := gen_random_uuid();
    r := pg_temp.cierra('op' || h, '{}', v_clave);
    assert r #>> '{suspendida,cirugia_id}' = pg_temp.t('c-op' || h)::text and r #> '{suspendida,material}' = 'null'
       and r #>> '{suspendida,fecha}' = (app.hoy_de_la_unidad(pg_temp.k('u' || h)) - 1)::text, r::text;
    assert pg_temp.como_esta('op' || h) = 'cancelada|1|cerrada|operada' and not pg_temp.en_suspendidas('op' || h), pg_temp.como_esta('op' || h);
    -- Motivo, fecha y quién, iguales; y sigue contando.
    select to_jsonb(s) - '{resuelta_en,operada_en_id,version,actualizado_en}'::text[] into ahora from public.cirugia_suspensiones s where s.cirugia_id = pg_temp.t('c-op' || h);
    assert ahora = antes, ahora::text;
    -- El mismo envío repetido contesta lo mismo.
    assert pg_temp.cierra('op' || h, '{}', v_clave) -> 'suspendida' = r -> 'suspendida';
    assert app.cierre_de_cirugia(u) -> 'suspendida_operada' = r -> 'suspendida';
    -- Lo que lee la familia: esa cirugía ya no se dice; nunca que se operó de urgencia.
    p := jsonb_populate_record(p, jsonb_build_object('unidad_id', pg_temp.k('u' || h), 'servicio_id', pg_temp.k('s' || h)));
    assert app.atencion_cirugia_de(p, pg_temp.t('c-op' || h)) is null;
    -- La vecina no la encuentra.
    perform pg_temp.soy(case h when 'a' then 'carla' else 'ana' end);
    assert pg_temp.no_la_ve(format('select app.fn_deshacer_suspendida_operada(%L)', u));
    assert pg_temp.como_esta('op' || h) = 'cancelada|1|cerrada|operada';
    perform pg_temp.soy(case h when 'a' then 'beto' else 'carla' end);
    r := app.fn_deshacer_suspendida_operada(u);
    assert r = jsonb_build_object('cirugia_id', pg_temp.t('c-op' || h), 'material', null, 'repetido', false), r::text;
    assert pg_temp.como_esta('op' || h) = 'suspendida|1|abierta' and pg_temp.en_suspendidas('op' || h);
    assert (select estado from public.cirugias where id = u) = 'realizada', 'la urgencia sigue cerrada';
    assert app.fn_deshacer_suspendida_operada(u) = '{"cirugia_id": null, "material": null, "repetido": true}';
    assert app.cierre_de_cirugia(u) -> 'suspendida_operada' = 'null';
  end loop;
end $$;

-- ── 5. Cuándo no ─────────────────────────────────────────────────────────────────────────────────
do $$
declare x record; r jsonb; n text;
begin
  for x in select * from (values
      ('otro código', 'Clavo de fémur derecho', '79.35', 'S72.0', 'Clavo de fémur derecho', '79.32', 'S72.0', '{}'::jsonb, false),
      ('otro lado', 'Clavo de fémur derecho', '79.35', 'S72.0', 'Clavo de fémur izquierdo', '79.35', 'S72.0', '{}', false),
      ('sin lado en la suspendida', 'Clavo de fémur', '79.35', 'S72.0', 'Clavo de fémur derecho', '79.35', 'S72.0', '{}', false),
      ('sin lado en ninguna', 'Clavo de fémur', '79.35', 'S72.0', 'Clavo de fémur', '79.35', 'S72.0', '{}', false),
      ('bilateral no es derecho', 'Clavo bilateral', '79.35', 'S72.0', 'Clavo de fémur derecho', '79.35', 'S72.0', '{}', false),
      ('se hizo otra', 'Clavo de fémur derecho', '79.35', 'S72.0', 'Clavo de fémur derecho', '79.35', 'S72.0',
        '{"fue_la_planeada": false, "procedimiento_cie9": "79.32", "procedimiento_texto": "Placa de radio derecho"}', false),
      ('se hizo esa', 'Clavo de fémur derecho', '79.35', 'S72.0', 'Lavado del muslo', '86.22', 'S72.0',
        '{"fue_la_planeada": false, "procedimiento_cie9": "79.35", "procedimiento_texto": "Clavo de fémur derecho"}', true),
      ('no lleva lado', 'Quitar apéndice', '47.09', 'K35.8', 'Apendicectomía abierta', '47.09', 'K35.8', '{}', true),
      ('no lleva lado y es otro diagnóstico', 'Quitar apéndice', '47.09', 'K35.8', 'Apendicectomía abierta', '47.09', 'K40.9', '{}', false)
    ) v (caso, s_texto, s_cie9, s_cie10, u_texto, u_cie9, u_cie10, mas, cierra) loop
    n := 'no-' || x.caso;
    perform pg_temp.suspendida(n, x.s_texto, 'a', x.s_cie9, x.s_cie10);
    perform pg_temp.hace(n);
    perform pg_temp.urgencia(n, x.u_texto, x.u_cie9, x.u_cie10);
    r := pg_temp.cierra(n, x.mas);
    assert (r -> 'suspendida' <> 'null') = x.cierra, x.caso || r::text;
    assert pg_temp.en_suspendidas(n) = not x.cierra, x.caso;
  end loop;

  -- La que se suspendió después de operarlo es otra.
  perform pg_temp.suspendida('despues', 'Clavo de fémur derecho');
  perform pg_temp.urgencia('despues', 'Clavo de fémur derecho');
  r := pg_temp.cierra('despues');
  assert r -> 'suspendida' = 'null' and pg_temp.en_suspendidas('despues');

  -- Dos que coinciden: no se sabe cuál.
  perform pg_temp.suspendida('dos', 'Clavo de fémur derecho');
  perform pg_temp.hace('dos');
  perform pg_temp.guardar('c-dos1', pg_temp.t('c-dos'));
  delete from t where t.n = 'c-dos';
  perform pg_temp.suspendida('dos', 'Clavo de fémur derecho', p_origen => 'externa');
  perform pg_temp.hace('dos');
  perform pg_temp.urgencia('dos', 'Clavo de fémur derecho');
  r := pg_temp.cierra('dos');
  assert r -> 'suspendida' = 'null' and pg_temp.en_suspendidas('dos') and pg_temp.en_suspendidas('dos1');

  -- La de consulta externa que nadie ligó, sí; y la que se reprogramó, no.
  perform pg_temp.suspendida('ext', 'Clavo de fémur', p_origen => 'externa', p_lado => 'derecho');
  perform pg_temp.hace('ext');
  perform pg_temp.urgencia('ext', 'Clavo de fémur derecho');
  r := pg_temp.cierra('ext');
  assert r #>> '{suspendida,cirugia_id}' = pg_temp.t('c-ext')::text and not pg_temp.en_suspendidas('ext'), r::text;
end $$;

-- ── 7. Material ──────────────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  -- Solo el suyo: el de la urgencia no se toca.
  perform pg_temp.suspendida('mat', 'Clavo de fémur derecho');
  perform pg_temp.hace('mat');
  perform pg_temp.pide('mat', 'Clavo ficticio');
  perform pg_temp.urgencia('mat', 'Clavo de fémur derecho');
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    values (pg_temp.k('ua'), pg_temp.k('sa'), 'urgencia', pg_temp.t('u-mat'), pg_temp.t('e-mat'), 'El de la urgencia', 'solicitado', pg_temp.k('p-ana'));
  r := pg_temp.cierra('mat');
  assert r #>> '{suspendida,material}' = 'Clavo ficticio', r::text;
  assert pg_temp.pedidos('mat') = 'Clavo ficticio|solicitado|cancelado', pg_temp.pedidos('mat');
  assert (select anulada_en is null from public.solicitudes_material where cirugia_id = pg_temp.t('u-mat'));
  r := app.fn_deshacer_suspendida_operada(pg_temp.t('u-mat'));
  assert r ->> 'material' = 'igual' and pg_temp.pedidos('mat') = 'Clavo ficticio|solicitado|vivo', r::text || pg_temp.pedidos('mat');
  assert (select anulada_en is null from public.solicitudes_material where cirugia_id = pg_temp.t('u-mat'));

  -- El que se pidió en Piso y la esperaba, también es suyo.
  perform pg_temp.suspendida('esp', 'Clavo de fémur derecho');
  perform pg_temp.hace('esp');
  perform pg_temp.pide('esp', 'Placa que espera', true);
  perform pg_temp.urgencia('esp', 'Clavo de fémur derecho');
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por)
    values (pg_temp.k('ua'), pg_temp.k('sa'), 'urgencia', pg_temp.t('u-esp'), pg_temp.t('e-esp'), 'El de la urgencia', 'solicitado', pg_temp.k('p-ana'));
  r := pg_temp.cierra('esp');
  assert r #>> '{suspendida,material}' = 'Placa que espera' and pg_temp.pedidos('esp') = 'Placa que espera|solicitado|cancelado', r::text || pg_temp.pedidos('esp');

  -- Otra persona pidió otro mientras tanto: ese vale y el de antes no regresa.
  perform pg_temp.pide('esp', 'Otro de otra persona', p_en => now());
  perform pg_temp.soy('beto');
  r := app.fn_deshacer_suspendida_operada(pg_temp.t('u-esp'));
  assert r ->> 'material' = 'otro' and pg_temp.pedidos('esp') = 'Otro de otra persona|solicitado|vivo # Placa que espera|solicitado|cancelado', r::text || pg_temp.pedidos('esp');
  assert pg_temp.como_esta('esp') = 'suspendida|1|abierta';

  -- También si ese otro se pidió en Piso y todavía espera cirugía: no quedan dos vivos.
  perform pg_temp.suspendida('piso', 'Clavo de fémur derecho');
  perform pg_temp.hace('piso');
  perform pg_temp.pide('piso', 'El de antes');
  perform pg_temp.urgencia('piso', 'Clavo de fémur derecho');
  r := pg_temp.cierra('piso');
  assert r #>> '{suspendida,material}' = 'El de antes', r::text;
  perform pg_temp.pide('piso', 'El que espera', true, p_en => now() + interval '1 second');
  r := app.fn_deshacer_suspendida_operada(pg_temp.t('u-piso'));
  assert r ->> 'material' = 'otro' and pg_temp.pedidos('piso') = 'El de antes|solicitado|cancelado', r::text || pg_temp.pedidos('piso');
  assert (select string_agg(nombre, ',') from public.solicitudes_material where estancia_id = pg_temp.t('e-piso') and anulada_en is null) = 'El que espera';

  -- Lo que se pidió después de salir es para lo que sigue: si es de la suspendida, sigue pendiente; si espera, se queda.
  perform pg_temp.suspendida('luego', 'Clavo de fémur derecho');
  perform pg_temp.hace('luego');
  perform pg_temp.pide('luego', 'Pedido después', p_en => now());
  perform pg_temp.urgencia('luego', 'Clavo de fémur derecho');
  r := pg_temp.cierra('luego');
  assert r -> 'suspendida' = 'null' and pg_temp.pedidos('luego') = 'Pedido después|solicitado|vivo', r::text || pg_temp.pedidos('luego');
  assert pg_temp.como_esta('luego') = 'suspendida|1|abierta';
  perform pg_temp.suspendida('sigue', 'Clavo de fémur derecho');
  perform pg_temp.hace('sigue');
  perform pg_temp.pide('sigue', 'Para lo que sigue', true, p_en => now());
  perform pg_temp.urgencia('sigue', 'Clavo de fémur derecho');
  r := pg_temp.cierra('sigue');
  assert r #>> '{suspendida,cirugia_id}' = pg_temp.t('c-sigue')::text and r #> '{suspendida,material}' = 'null', r::text;
  assert (select count(*) from public.solicitudes_material where estancia_id = pg_temp.t('e-sigue') and cirugia_id is null and anulada_en is null) = 1;

  -- El pendiente de elegirlo deja de pedirse, y regresa.
  perform pg_temp.suspendida('pen', 'Clavo de fémur derecho');
  perform pg_temp.hace('pen');
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_en)
    values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.t('e-pen'), 'material_osteosintesis', 'manual', now() - interval '1 day');
  perform pg_temp.pide('pen', 'Con su pendiente');
  update public.solicitudes_material m set pendiente_id = p.id from public.pendientes p
   where p.estancia_id = pg_temp.t('e-pen') and p.tipo = 'material_osteosintesis' and m.cirugia_id = pg_temp.t('c-pen');
  perform pg_temp.urgencia('pen', 'Clavo de fémur derecho');
  for i in 1..2 loop
    r := pg_temp.cierra('pen');
    assert r #>> '{suspendida,material}' = 'Con su pendiente' and pg_temp.pendientes('pen', 'material_osteosintesis') = 0, r::text;
    if i = 1 then
      r := app.fn_deshacer_suspendida_operada(pg_temp.t('u-pen'));
      assert r ->> 'material' = 'igual', r::text;
    else
      perform app.fn_anular_cierre(pg_temp.t('u-pen'), 'Se cerró la de otro paciente');
    end if;
    assert pg_temp.pendientes('pen', 'material_osteosintesis') = 1 and pg_temp.pedidos('pen') = 'Con su pendiente|solicitado|vivo', pg_temp.pedidos('pen');
    -- El pedido apunta al pendiente que renació.
    assert (select p.estado = 'abierto' from public.solicitudes_material m join public.pendientes p on p.id = m.pendiente_id
             where m.cirugia_id = pg_temp.t('c-pen') and m.anulada_en is null), 'su pendiente, vuelta ' || i;
    if i = 1 then
      perform app.fn_anular_cierre(pg_temp.t('u-pen'), 'Otra vez');
    end if;
  end loop;
end $$;

-- El pendiente que renació al anular es de la que sigue abierta: si la urgencia se cierra con otra operación, se queda; si es la
-- misma, se cierran los dos. También con «Deshacer» de por medio, y en los dos hospitales.
do $$
declare h text; v_deshacer boolean; n text; r jsonb;
begin
  foreach h in array array['a', 'b'] loop
    foreach v_deshacer in array array[false, true] loop
      n := 'ren-' || h || v_deshacer;
      perform pg_temp.suspendida(n, 'Clavo de fémur derecho', h => h);
      perform pg_temp.hace(n);
      insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen, creado_en)
        select e.unidad_id, e.servicio_id, e.id, 'material_osteosintesis', 'manual', now() - interval '1 day' from public.estancias e where e.id = pg_temp.t('e-' || n);
      perform pg_temp.urgencia(n, 'Clavo de fémur derecho', h => h);
      r := pg_temp.cierra(n);
      assert r #>> '{suspendida,cirugia_id}' = pg_temp.t('c-' || n)::text and pg_temp.pendientes(n, 'material_osteosintesis') = 0, n || r::text;
      if v_deshacer then
        perform app.fn_deshacer_suspendida_operada(pg_temp.t('u-' || n));
      end if;
      perform app.fn_anular_cierre(pg_temp.t('u-' || n), 'No fue esa operación');
      assert pg_temp.como_esta(n) = 'suspendida|1|abierta' and pg_temp.pendientes(n, 'material_osteosintesis') = 1, n;
      r := pg_temp.cierra(n, '{"fue_la_planeada": false, "procedimiento_cie9": "79.32", "procedimiento_texto": "Placa de radio derecho"}');
      assert pg_temp.como_esta(n) = 'suspendida|1|abierta' and pg_temp.pendientes(n, 'material_osteosintesis') = 1, n || ' con otra: ' || r::text;
      perform app.fn_anular_cierre(pg_temp.t('u-' || n), 'Sí era la misma');
      r := pg_temp.cierra(n);
      assert pg_temp.como_esta(n) = 'cancelada|1|cerrada|operada' and pg_temp.pendientes(n, 'material_osteosintesis') = 0, n || ' con la misma: ' || r::text;
    end loop;
  end loop;
  perform pg_temp.soy('ana');
end $$;

-- ── 8. «Anular cierre» ───────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb; v_antes text;
begin
  perform pg_temp.suspendida('anu', 'Clavo de fémur derecho');
  perform pg_temp.hace('anu');
  perform pg_temp.pide('anu', 'Clavo ficticio');
  -- Con «Programar sin protocolo»: termina con ella y regresa con ella.
  perform app.fn_programar_directo(pg_temp.t('e-anu'), gen_random_uuid());
  perform pg_temp.urgencia('anu', 'Clavo de fémur derecho');
  perform pg_temp.cierra('anu');
  assert not exists (select from public.programaciones_directas where estancia_id = pg_temp.t('e-anu') and terminada_en is null);
  r := app.fn_anular_cierre(pg_temp.t('u-anu'), 'Se cerró la de otro paciente');
  assert r ->> 'estado' = 'programada' and pg_temp.como_esta('anu') = 'suspendida|1|abierta' and pg_temp.pedidos('anu') = 'Clavo ficticio|solicitado|vivo',
    pg_temp.como_esta('anu') || pg_temp.pedidos('anu');
  assert exists (select from public.programaciones_directas where estancia_id = pg_temp.t('e-anu') and terminada_en is null and deshecha_en is null);
  assert pg_temp.falla(format('update public.programaciones_directas set puesta_en = now() - interval ''1 hour'' where estancia_id = %L', pg_temp.t('e-anu'))) is not null;
  -- Se cierra bien: se vuelve a cerrar.
  r := pg_temp.cierra('anu');
  assert r #>> '{suspendida,cirugia_id}' = pg_temp.t('c-anu')::text and pg_temp.como_esta('anu') = 'cancelada|1|cerrada|operada', r::text;
  -- Deshecho a mano y luego anulado: nada se repite.
  perform app.fn_deshacer_suspendida_operada(pg_temp.t('u-anu'));
  perform app.fn_anular_cierre(pg_temp.t('u-anu'), 'Otra vez');
  assert pg_temp.como_esta('anu') = 'suspendida|1|abierta' and pg_temp.pedidos('anu') = 'Clavo ficticio|solicitado|vivo';
end $$;

-- ── 9. Ya no se deshace ──────────────────────────────────────────────────────────────────────────
do $$
declare q text;
begin
  perform pg_temp.suspendida('egr', 'Clavo de fémur derecho');
  perform pg_temp.hace('egr');
  perform pg_temp.urgencia('egr', 'Clavo de fémur derecho');
  perform pg_temp.cierra('egr');
  perform pg_temp.egresa(pg_temp.t('e-egr'), null);
  q := format('select app.fn_deshacer_suspendida_operada(%L)', pg_temp.t('u-egr'));
  assert pg_temp.falla(q) ->> 'pista' = 'paciente_egresado', pg_temp.falla(q)::text;
  assert pg_temp.como_esta('egr') = 'cancelada|1|cerrada|operada';
  perform pg_temp.deshace(pg_temp.t('e-egr'));
  assert pg_temp.como_esta('egr') = 'cancelada|1|cerrada|operada', 'deshacer el egreso no la abre';
  perform app.fn_deshacer_suspendida_operada(pg_temp.t('u-egr'));
  assert pg_temp.como_esta('egr') = 'suspendida|1|abierta';
end $$;

-- ── 10. Donde se lee ─────────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb; c uuid; s record; v_hoy date := app.hoy_de_la_unidad(pg_temp.k('ua'));
begin
  perform pg_temp.soy('ana');
  c := pg_temp.t('c-ext');
  r := app.cierre_de_cirugia(c) -> 'suspension';
  assert not (r ->> 'resuelta')::boolean and r ->> 'operada_el' is not null and r ->> 'causa' = 'falta_insumos', r::text;
  assert pg_temp.falla(format('select app.cirugia_de_qr(%L)', (select codigo_qr from public.cirugias where id = c))) ->> 'pista' = 'cancelada';
  insert into public.solicitudes_externa (unidad_id, servicio_id, cirugia_id, edad, labs_fecha, vpo_fecha, vpa_fecha, declarado_por, declarado_en, enviada_el, clave_idempotencia)
    values (pg_temp.k('ua'), pg_temp.k('sa'), c, 40, current_date - 3, current_date - 3, current_date - 3, pg_temp.k('p-ana'), now(), current_date - 2, gen_random_uuid());
  select to_jsonb(x) as j into s from app.solicitudes_servicio_detalle(null, null, null) x where x.cirugia_id = c;
  assert s.j ->> 'estado' = 'cancelada' and s.j::text like '%"Se operó de urgencia"%' and s.j::text like '%Después se operó de urgencia%'
     and s.j ->> 'cerrada_el' = (r ->> 'operada_el') and (s.j ->> 'veces_suspendida')::integer = 0 and s.j ->> 'cerrada_por' = 'urgencia', s.j::text;  -- 1529: su registro ficticio no tenía lugar
  assert exists (select from app.solicitudes_servicio_cierres() x where to_jsonb(x)::text like '%' || (r ->> 'operada_el') || '%');
end $$;
rollback;
