-- 1473 · La salida del operado no se guarda encima de lo que no se vio, y quien operó suplía ese día. Dos hospitales, y todo
-- se repite en los dos.
-- 1. Con lo visto al día, guarda. 2. Si Beto cambió el estado, a Ana se le dice qué hay y quién, y no queda nada.
-- 3. Lo que cambió ella misma no se le pregunta. 4. Grave va en el mismo guardado: los dos o ninguno. 5. El envío repetido, también si en medio lo egresaron.
-- 6. Sin lo visto, como antes. 7. Al ingresar a un operado: el de fuera, solo si suplía el día de la cirugía. 8. La vecina.
begin;

create function pg_temp.k(n text) returns uuid language sql immutable as $$ select md5('1473-' || n)::uuid $$;
create function pg_temp.soy(n text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.k(n)::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true) $$;
create function pg_temp.falla(q text) returns text language plpgsql as $$
declare h text; t text; d text;
begin
  execute q;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint, t = message_text, d = pg_exception_detail;
  return concat_ws('|', sqlstate, h, t, d);
end $$;

create function pg_temp.sembrar(h text, zona text) returns void language plpgsql as $$
declare
  u uuid := pg_temp.k('u' || h); s uuid := pg_temp.k('s' || h); v_hoy date; x text; i integer := 0;
begin
  insert into public.unidades (id, nombre, zona_horaria) values (u, 'Hospital 1473 ' || h, zona);
  insert into public.servicios (id, unidad_id, nombre, clave) values (s, u, 'Ortopedia', 'q1473-' || h);
  insert into public.configuracion_servicio (servicio_id, unidad_id) values (s, u);
  insert into auth.users (id, is_anonymous) values (pg_temp.k('ana' || h), false), (pg_temp.k('beto' || h), false);
  insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
    (pg_temp.k('p-ana' || h), u, s, 'jefe', 'Ana ' || h, pg_temp.k('ana' || h)),
    (pg_temp.k('p-beto' || h), u, s, 'jefe', 'Beto ' || h, pg_temp.k('beto' || h)),
    (pg_temp.k('p-base' || h), u, s, 'medico_base', 'Base ' || h, null),
    (pg_temp.k('p-baja' || h), u, s, 'medico_base', 'Baja ' || h, null),
    (pg_temp.k('p-fuera' || h), u, s, 'medico_base', 'Fuera ' || h, null);
  update public.personal set activo = false where id = pg_temp.k('p-baja' || h);
  insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, de_fuera) values
    (pg_temp.k('p-base' || h), u, s, '81473001', false), (pg_temp.k('p-fuera' || h), u, s, '81473002', true);
  v_hoy := app.hoy_de_la_unidad(u);
  set local session_replication_role = replica;
  -- Suplió de hace 6 a hace 4 días: ya terminó.
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
    values (u, s, pg_temp.k('p-base' || h), 'comision', v_hoy - 6, v_hoy - 4, pg_temp.k('p-fuera' || h));
  set local session_replication_role = origin;
  foreach x in array array['uno', 'dos', 'tres', 'cuatro', 'cinco'] loop
    i := i + 1;
    insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo)
      values (pg_temp.k('pa-' || x || h), u, s, app.nss_canonico('981473000' || i), '1M1990OR', 'Paciente ' || x);
    insert into public.estancias (id, unidad_id, servicio_id, paciente_id, edad_al_ingreso, ingreso_en, diagnostico_cie10,
                                  diagnostico_texto, via_ingreso, clave_idempotencia)
      values (pg_temp.k('e-' || x || h), u, s, pg_temp.k('pa-' || x || h), 40, now() - interval '2 days', 'S72.0',
              'Fractura ficticia', 'urgencias', gen_random_uuid());
    insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_texto,
                                 entrada_quirofano, salida_quirofano, cerrada_en)
      values (pg_temp.k('c-' || x || h), u, s, pg_temp.k('pa-' || x || h), pg_temp.k('e-' || x || h), 'piso', 'realizada',
              'Osteosíntesis', now() - interval '4 hours', now() - interval '2 hours', now() - interval '1 hour');
  end loop;
end $$;
select pg_temp.sembrar('a', 'America/Mexico_City'), pg_temp.sembrar('b', 'America/Tijuana');

create function pg_temp.visto(e uuid) returns jsonb language sql security definer as $$
  select jsonb_build_object('estado', jsonb_build_object('estado', x.estado, 'motivo', x.estado_motivo),
                            'grave', jsonb_build_object('grave', x.grave, 'motivo', x.grave_motivo))
    from public.estancias x where x.id = e $$;
-- Cómo quedó: cuántas salidas dichas, el estado y si está grave.
create function pg_temp.quedo(e uuid) returns text language sql security definer as $$
  select (select count(*) from public.salidas_operado s where s.estancia_id = e) || ' ' || x.estado || coalesce(' grave: ' || x.grave_motivo, '')
    from public.estancias x where x.id = e $$;
create function pg_temp.ingreso(n integer, medico text, dia timestamptz) returns text language sql as $$
  select format($q$select app.fn_ingresar_paciente(gen_random_uuid(), 'Operado %s', 'posquirurgico', p_nss => '981473010%s',
    p_agregado => '1M1960OR', p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_diagnostico_texto => 'Fractura de prueba',
    p_medico_tratante_id => %L, p_cirujano_id => %L, p_ingreso_en => %L)$q$, n, n,
    pg_temp.k('p-base' || right(medico, 1)), pg_temp.k('p-' || medico), dia) $$;
create function pg_temp.internado(n integer, h text) returns uuid language sql security definer as $$
  select e.id from public.estancias e join public.pacientes p on p.id = e.paciente_id
   where e.servicio_id = pg_temp.k('s' || h) and p.nombre_completo = 'Operado ' || n $$;
create function pg_temp.urgencia(llamada text, medico text, entrada timestamptz) returns text language sql as $$
  select format('select %s%L::jsonb, gen_random_uuid())', llamada, jsonb_strip_nulls(jsonb_build_object(
    'diagnostico_cie10', 'S72.0', 'diagnostico_texto', 'Fractura de prueba', 'procedimiento_cie9', '79.35',
    'procedimiento_texto', 'Osteosíntesis de prueba', 'motivo', 'fractura_expuesta', 'cirujano_id', pg_temp.k('p-' || medico),
    'entrada_en', entrada))) $$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;

do $$
declare
  h text; otra text; e uuid; v jsonb; r jsonb; r2 jsonb; f text; k uuid;
begin
  foreach h in array array['a', 'b'] loop
    otra := translate(h, 'ab', 'ba');
    -- 1. Al día, guarda.
    perform pg_temp.soy('ana' || h);
    e := pg_temp.k('e-uno' || h); v := pg_temp.visto(e);
    r := app.fn_salida_operado(e, 'prealta', null, pg_temp.k('c-uno' || h), v);
    assert r ->> 'estado' = 'prealta' and pg_temp.quedo(e) = '1 prealta', pg_temp.quedo(e);
    -- 3. Con lo de antes a la vista, pero lo cambió ella misma.
    perform app.fn_salida_operado(e, 'alta', p_visto => v);
    assert pg_temp.quedo(e) = '2 listo_para_alta', pg_temp.quedo(e);
    -- 2. Beto lo cambió y Ana no lo vio.
    perform pg_temp.soy('beto' || h);
    perform app.fn_cambiar_estado(e, 'en_evolucion', 'Fiebre');
    perform pg_temp.soy('ana' || h);
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L, p_visto => %L)', e, 'prealta', v));
    assert f like 'PT409|dato_cambio|%' and f like '%"dato": "estado"%' and f like '%Fiebre%' and f like '%Beto ' || h || '%', 'dice qué hay y quién: ' || f;
    assert pg_temp.quedo(e) = '2 en_evolucion', 'y no guarda: ' || pg_temp.quedo(e);
    perform app.fn_salida_operado(e, 'prealta', p_visto => pg_temp.visto(e));
    assert pg_temp.quedo(e) = '3 prealta', 'ya con eso a la vista, sí';

    -- 4. Grave, en el mismo guardado.
    e := pg_temp.k('e-dos' || h); v := pg_temp.visto(e);
    r := app.fn_salida_operado(e, 'en_evolucion', 'Se agravó', p_visto => v, p_grave => ' Sangrado ');
    assert pg_temp.quedo(e) = '1 en_evolucion grave: Sangrado', pg_temp.quedo(e);
    assert (r ->> 'version')::integer = (select x.version from public.estancias x where x.id = e), 'contesta la versión que quedó';
    e := pg_temp.k('e-tres' || h); v := pg_temp.visto(e);
    perform pg_temp.soy('beto' || h);
    perform app.fn_marcar_grave(e, true, 'Choque');
    perform pg_temp.soy('ana' || h);
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L, %L, p_visto => %L, p_grave => %L)', e, 'en_evolucion', 'Se agravó',
           v || jsonb_build_object('estado', pg_temp.visto(e) -> 'estado'), 'Sangrado'));
    assert f like 'PT409|dato_cambio|%' and f like '%"dato": "grave"%' and f like '%Choque%', f;
    assert pg_temp.quedo(e) not like '1 %' and pg_temp.quedo(e) like '%grave: Choque', 'ni la salida ni lo grave: ' || pg_temp.quedo(e);
    perform app.fn_salida_operado(e, 'en_evolucion', 'Se agravó', p_visto => v || jsonb_build_object('estado', pg_temp.visto(e) -> 'estado'));
    assert pg_temp.quedo(e) = '1 en_evolucion grave: Choque', 'sin marcarlo grave, lo grave no estorba: ' || pg_temp.quedo(e);

    -- 5. El mismo envío dos veces, con un cambio de Beto en medio.
    e := pg_temp.k('e-cuatro' || h); v := pg_temp.visto(e); k := gen_random_uuid();
    r := app.fn_salida_operado(e, 'prealta', p_visto => v, p_clave => k);
    perform pg_temp.soy('beto' || h);
    perform app.fn_cambiar_estado(e, 'en_evolucion', 'Fiebre');
    perform pg_temp.soy('ana' || h);
    r2 := app.fn_salida_operado(e, 'prealta', p_visto => v, p_clave => k);
    assert r2 = r and pg_temp.quedo(e) = '1 en_evolucion', 'contesta lo que ya quedó, sin volver a guardar: ' || r2;
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L, p_visto => %L, p_clave => %L)', e, 'alta', v, k));
    assert f like '22023|clave_usada|%', 'con otros datos no se da por guardado: ' || f;

    -- Y si en medio lo egresó Beto: el envío repetido contesta lo guardado; uno nuevo dice quién lo egresó y cuándo.
    perform pg_temp.soy('beto' || h);
    perform app.fn_egresar_censo(e, 'alta', 'propios_medios', null, 'no_aplican');
    perform pg_temp.soy('ana' || h);
    r2 := app.fn_salida_operado(e, 'prealta', p_visto => v, p_clave => k);
    assert r2 = r, 'lo que ya quedó, aunque después egresara: ' || r2;
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L, p_visto => %L, p_clave => %L)', e, 'alta', v, gen_random_uuid()));
    assert f like 'P0001|egresado|%' and f like '%Beto ' || h || '%' and f like '%"en": "%', 'dice quién lo egresó y cuándo: ' || f;
    assert pg_temp.quedo(e) like '1 %', 'y no guarda otra: ' || pg_temp.quedo(e);

    -- 6. Sin lo visto, como antes.
    e := pg_temp.k('e-cinco' || h);
    perform pg_temp.soy('beto' || h);
    perform app.fn_cambiar_estado(e, 'en_evolucion', 'Fiebre');
    perform pg_temp.soy('ana' || h);
    perform app.fn_salida_operado(e, 'alta');
    assert pg_temp.quedo(e) = '1 listo_para_alta', pg_temp.quedo(e);

    -- 7. Quien operó al ingresar a un operado. Cuenta el día de la cirugía, no el de la captura (hoy ya no suple).
    f := pg_temp.falla(pg_temp.ingreso(1, 'fuera' || h, now()));
    assert f like '22023|cirujano|Ese médico no suplía ese día%', f;
    f := pg_temp.falla(pg_temp.ingreso(1, 'fuera' || h, now() - interval '5 days'));
    assert f is null, 'el día que suplía, aunque se capture tarde: ' || f;
    f := pg_temp.falla(pg_temp.ingreso(5, 'fuera' || h, now() - interval '3 days'));
    assert f is null, 'operado su última noche e ingresado al día siguiente: ' || f;
    -- La urgencia de ese mismo ingreso decide igual; la de un internado que no entró operado, solo por el día de la entrada.
    f := pg_temp.falla(pg_temp.urgencia(format('app.fn_urgencia_del_ingreso(%L, ', pg_temp.internado(5, h)), 'fuera' || h, null));
    assert f is null, 'su urgencia, igual que el ingreso: ' || f;
    f := pg_temp.falla(pg_temp.urgencia(format('app.fn_solicitar_urgencia(%L, ', jsonb_build_object('estancia_id', pg_temp.k('e-dos' || h))),
                                        'fuera' || h, now() - interval '3 days'));
    assert f like '22023|cirujano|Ese médico no suple ese día%', 'la de otro internado, no: ' || coalesce(f, 'pasó');
    f := pg_temp.falla(pg_temp.ingreso(6, 'fuera' || h, now() - interval '2 days'));
    assert f like '22023|cirujano|%', 'dos días después, ya no: ' || f;
    f := pg_temp.falla(pg_temp.ingreso(7, 'fuera' || h, now() - interval '7 days'));
    assert f like '22023|cirujano|%', 'el día antes de empezar a suplir, no: ' || coalesce(f, 'pasó');
    f := pg_temp.falla(pg_temp.ingreso(8, 'ana' || h, now()));
    assert f is null, 'quien es titular de la jefatura, siempre: ' || f;
    f := pg_temp.falla(pg_temp.ingreso(2, 'base' || h, now()));
    assert f is null, 'los del servicio, siempre: ' || f;
    f := pg_temp.falla(pg_temp.ingreso(3, 'baja' || h, now()));
    assert f like '22023%debe ser médico activo%', 'una baja, como siempre: ' || f;
    f := pg_temp.falla(replace(pg_temp.ingreso(4, 'base' || h, now()), pg_temp.k('p-base' || h)::text, pg_temp.k('p-base' || otra)::text));
    assert f like '22023%', 'ni uno del otro hospital: ' || f;

    -- 8. La vecina no lo ve ni lo toca.
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L)', pg_temp.k('e-uno' || otra), 'alta'));
    assert f like 'P0002|%no encontrado%', f;
    f := pg_temp.falla(format('select app.fn_salida_operado(%L, %L, null, %L)', pg_temp.k('e-uno' || h), 'alta', pg_temp.k('c-uno' || otra)));
    assert f like 'P0001|%No hay una cirugía%', f;
  end loop;
end $$;
rollback;
