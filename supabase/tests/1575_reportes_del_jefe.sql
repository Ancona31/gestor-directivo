-- 1575 · Reportes del jefe: estancia prolongada, en espera de cirugía, procedimientos del mes y suspendidas.
-- Con dos hospitales (a y b) y otro servicio del «a» (e): cada jefe, lo de su servicio.
begin;
\ir lib/dos_hospitales.sql

create function pg_temp.hoy(h text) returns date language sql security definer as $$ select app.hoy_de_la_unidad(pg_temp.id_de(h)) $$;
create function pg_temp.r(p_mes date default null) returns jsonb language sql as $$ select app.reportes_del_jefe(p_mes) $$;
-- Los nombres de una lista, en su orden.
create function pg_temp.nombres(x jsonb, clave text default null) returns text language sql as $$
  select coalesce(string_agg(t ->> 'paciente', ', ' order by o), '') from jsonb_array_elements(x) with ordinality y (t, o)
   where clave is null or (t ->> clave)::boolean $$;
create function pg_temp.uno(x jsonb, p_nombre text) returns jsonb language sql as $$
  select t from jsonb_array_elements(x) t where t ->> 'paciente' = p_nombre $$;
create function pg_temp.error_de(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'sin error';
exception when others then
  return sqlstate;
end $$;

-- Un paciente con su internamiento, y su cirugía si la lleva.
create function pg_temp.internado(h text, n int, p_nombre text, p_dias int, mas jsonb default '{}') returns void language sql as $$
  select pg_temp.agregar(h, 'pacientes', jsonb_build_object('id', n, 'nombre_completo', p_nombre, 'nss', '98' || lpad(n::text, 7, '0') || strpos('abef', h), 'agregado', '1M1980OR', 'fusionado_en_id', null), h);
  select pg_temp.agregar(h, 'estancias', jsonb_build_object('id', n, 'clave_idempotencia', n, 'egreso_clave', null, 'paciente_id', n, 'cama', 'P-' || n || h, 'edad_al_ingreso', 30 + n,
    'ingreso_en', now() - make_interval(days => p_dias), 'estado', 'recien_ingresado', 'diagnostico_cie10', 'S72.0', 'diagnostico_texto', 'Fractura de prueba',
    'lado', 'derecho', 'requiere_protocolo', true, 'medico_tratante_id', 4, 'reingreso_de_id', null, 'suplente_cirujano_id', null, 'suplente_de_id', null, 'egreso_en', null,
    'rol_previo_personal_id', null, 'ingreso_de_cirugia_id', null) || mas, h) $$;
create function pg_temp.cirugia(h text, n int, p_paciente int, p_estado text, mas jsonb default '{}') returns void language sql as $$
  select pg_temp.agregar(h, 'cirugias', jsonb_build_object('id', n, 'cierre_clave', null, 'paciente_id', p_paciente, 'estancia_id', p_paciente, 'origen', 'piso', 'estado', p_estado,
    'procedimiento_planeado_texto', 'Clavo de prueba', 'cirujano_id', 4, 'programacion_actual_id', null, 'separada_estancia_id', null, 'folio', 100 + n,
    'cerrada_en', case when p_estado = 'realizada' then now() end, 'requiere_material', false, 'codigo_qr', encode(sha256((h || n)::bytea), 'hex')) || mas, h) $$;
create function pg_temp.lugar(h text, n int, p_cirugia int, p_fecha date, mas jsonb default '{}') returns void language sql as $$
  select pg_temp.agregar(h, 'programaciones_quirofano', jsonb_build_object('id', n, 'clave_idempotencia', n, 'cirugia_id', p_cirugia, 'cirugia_otro_id', null, 'fecha', p_fecha,
    'inicio', p_fecha + time '15:00', 'fin', p_fecha + time '16:00', 'turno', 'matutino', 'espacio', null, 'estado', 'programada') || mas, h) $$;
create function pg_temp.cayo(h text, n int, p_cirugia int, p_lugar int, mas jsonb default '{}') returns void language sql as $$
  select pg_temp.agregar(h, 'cirugia_suspensiones', jsonb_build_object('id', n, 'clave_idempotencia', n, 'cirugia_id', p_cirugia, 'programacion_id', p_lugar, 'tipo', 'suspendida',
    'causa', 'falta_insumos', 'grupo', 'material', 'reprogramada_en_id', null, 'egreso_estancia_id', null, 'salida_estancia_id', null, 'operada_en_id', null, 'cuenta_en_estadistica', true) || mas, h) $$;
create function pg_temp.externa(h text, n int, p_nombre text, p_dias int, p_estado text, solicitud jsonb default '{}', mas jsonb default '{}') returns void language sql as $$
  select pg_temp.agregar(h, 'pacientes', jsonb_build_object('id', n, 'nombre_completo', p_nombre, 'nss', '97' || lpad(n::text, 7, '0') || strpos('abef', h), 'agregado', '1M1980OR', 'fusionado_en_id', null), h);
  select pg_temp.cirugia(h, n, n, p_estado, jsonb_build_object('origen', 'externa', 'estancia_id', null) || mas);
  select pg_temp.agregar(h, 'solicitudes_externa', jsonb_build_object('id', n, 'clave_idempotencia', n, 'cirugia_id', n, 'edad', 50, 'enviada_el', pg_temp.hoy(h) - p_dias,
    'labs_fecha', pg_temp.hoy(h) - 5, 'vpo_fecha', pg_temp.hoy(h) - 5, 'vpa_fecha', pg_temp.hoy(h) - 5, 'retirada_en', null, 'retirada_por', null) || solicitud, h) $$;

set local session_replication_role = replica;
-- Lo sembrado se hace a un lado, para contar solo lo de esta prueba.
update public.estancias set egreso_en = now(), egreso_tipo = 'alta' where egreso_en is null;
update public.cirugias set estado = 'cancelada', cerrada_en = null, destino_tras_cirugia = null, defuncion_en = null, programacion_actual_id = null;
update public.cirugia_suspensiones set cuenta_en_estadistica = false;
update public.configuracion_servicio set umbrales = coalesce(umbrales, '{}') || '{"estancia_prolongada_dias": 7}', banderas = '{}';

do $$
declare
  h text;
  v_hoy date;
  v_mes date;
begin
  foreach h in array array['a', 'b', 'e'] loop
    v_hoy := pg_temp.hoy(case h when 'e' then 'a' else h end);
    v_mes := date_trunc('month', v_hoy)::date;
    -- En piso. Ana: 7 días, no es prolongada, y espera. Beto: 8 días, detenida su alta. Caro: 12 días, con fecha. Diana: 9 días, suspendida sin fecha.
    perform pg_temp.internado(h, 11, 'Ana ' || h, 7);
    perform pg_temp.internado(h, 12, 'Beto ' || h, 8, '{"estado": "alta_demorada", "estado_motivo": "Sin ambulancia", "estado_manual": true}');
    perform pg_temp.internado(h, 13, 'Caro ' || h, 12, '{"estado": "programado"}');
    perform pg_temp.cirugia(h, 13, 13, 'programada');
    perform pg_temp.lugar(h, 13, 13, v_hoy + 3);
    perform pg_temp.internado(h, 14, 'Diana ' || h, 9, '{"estado": "listo_para_programar"}');
    perform pg_temp.cirugia(h, 14, 14, 'suspendida');
    perform pg_temp.lugar(h, 14, 14, v_hoy, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.cayo(h, 14, 14, 14, '{"que_falta": "Placa de prueba"}');
    -- Eva ya egresó y Fer no lleva protocolo: ninguno espera; Fer tampoco es prolongada.
    perform pg_temp.internado(h, 15, 'Eva ' || h, 40, jsonb_build_object('egreso_en', now(), 'egreso_tipo', 'alta'));
    perform pg_temp.internado(h, 16, 'Fer ' || h, 2, '{"estado": "en_evolucion", "estado_motivo": "Curaciones", "estado_manual": true, "requiere_protocolo": false}');
    -- Gil se operó hace 3 días y espera otra: su espera corre desde esa.
    perform pg_temp.internado(h, 17, 'Gil ' || h, 20);
    perform pg_temp.cirugia(h, 17, 17, 'realizada', jsonb_build_object('entrada_quirofano', now() - interval '3 days', 'salida_quirofano', now() - interval '3 days', 'origen', 'urgencia', 'procedimiento_realizado_texto', 'Aseo de prueba'));

    -- Iris, lista para alta desde hace 3 días: el censo ya dice «Alta demorada». Jade, ya sin protocolo, con su suspendida abierta.
    perform pg_temp.internado(h, 18, 'Iris ' || h, 11, jsonb_build_object('estado', 'listo_para_alta', 'estado_manual', true, 'estado_desde', now() - interval '3 days', 'requiere_protocolo', false));
    perform pg_temp.internado(h, 19, 'Jade ' || h, 1, '{"estado": "en_evolucion", "estado_motivo": "Curaciones", "estado_manual": true, "requiere_protocolo": false}');
    perform pg_temp.cirugia(h, 19, 19, 'suspendida');
    perform pg_temp.lugar(h, 19, 19, v_hoy, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.cayo(h, 19, 19, 19, '{"cuenta_en_estadistica": false}');

    -- Zoe llegó de urgencia hace 6 días, se suspendió y no está internada; Yago, también sin internarse, ya se operó hoy.
    perform pg_temp.externa(h, 25, 'Zoe ' || h, 6, 'cancelada', '{}');
    perform pg_temp.cirugia(h, 26, 25, 'suspendida', jsonb_build_object('estancia_id', null, 'origen', 'urgencia', 'solicitada_en', now() - interval '6 days'));
    perform pg_temp.lugar(h, 26, 26, v_hoy, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.cayo(h, 26, 26, 26, '{"cuenta_en_estadistica": false}');
    perform pg_temp.agregar(h, 'cirugia_urgencias', jsonb_build_object('id', 26, 'clave_idempotencia', 26, 'cirugia_id', 26, 'edad', 33, 'motivo', 'infeccion', 'motivo_texto', null, 'folio_texto', 'UR-261230-26'), h);
    perform pg_temp.externa(h, 27, 'Yago ' || h, 6, 'cancelada', '{}');
    perform pg_temp.cirugia(h, 28, 27, 'realizada', jsonb_build_object('estancia_id', null, 'origen', 'urgencia', 'entrada_quirofano', now()));
    perform pg_temp.agregar(h, 'cirugia_urgencias', jsonb_build_object('id', 28, 'clave_idempotencia', 28, 'cirugia_id', 28, 'edad', 44, 'motivo', 'infeccion', 'motivo_texto', null, 'folio_texto', 'UR-261230-28'), h);

    -- Consulta externa. Hugo: 30 días, laboratorios vencidos e incapacidad. Inés: 4, sin nada que le falte. Joel ya tiene fecha. Kira se retiró.
    perform pg_temp.externa(h, 21, 'Hugo ' || h, 30, 'en_cola', jsonb_build_object('labs_fecha', v_hoy - 200));
    perform pg_temp.agregar(h, 'incapacidades', jsonb_build_object('id', 21, 'paciente_id', 21, 'cirugia_id', 21, 'inicio', v_hoy - 9, 'cerrada_en', null), h);
    perform pg_temp.externa(h, 22, 'Ines ' || h, 4, 'en_cola');
    perform pg_temp.externa(h, 23, 'Joel ' || h, 50, 'programada');
    perform pg_temp.lugar(h, 23, 23, v_hoy + 5);
    perform pg_temp.externa(h, 24, 'Kira ' || h, 60, 'cancelada', jsonb_build_object('retirada_en', now(), 'retirada_por', 4, 'retiro_motivo', 'Ya no la necesita'));

    -- Hechas: la de Gil hace 3 días (puede caer en el mes anterior), una del primer día de este mes y una del último del anterior.
    perform pg_temp.externa(h, 31, 'Lena ' || h, 90, 'realizada', '{}', jsonb_build_object('entrada_quirofano', (v_mes + time '12:00') at time zone app.zona_horaria_unidad(pg_temp.id_de(case h when 'e' then 'a' else h end))));
    perform pg_temp.lugar(h, 31, 31, v_mes);
    perform pg_temp.externa(h, 32, 'Mara ' || h, 90, 'realizada', '{}', jsonb_build_object('entrada_quirofano', null));
    perform pg_temp.lugar(h, 32, 32, v_mes - 1, '{"turno": "vespertino"}');

    -- Suspendidas del mes anterior: Nora ya con otra fecha, Omar cancelada, Paz se operó como urgencia y Quim, que no cuenta.
    perform pg_temp.externa(h, 41, 'Nora ' || h, 90, 'programada');
    perform pg_temp.lugar(h, 41, 41, v_mes - 2, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.lugar(h, 51, 41, v_hoy + 7);
    perform pg_temp.cayo(h, 41, 41, 41, jsonb_build_object('resuelta_en', now(), 'reprogramada_en_id', 51, 'causa', 'falta_osteosintesis', 'que_falta', 'Clavo'));
    perform pg_temp.externa(h, 42, 'Omar ' || h, 90, 'cancelada');
    perform pg_temp.lugar(h, 42, 42, v_mes - 3, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'cancelada'));
    perform pg_temp.cayo(h, 42, 42, 42, '{"tipo": "cancelada", "causa": "negativa_paciente", "grupo": null}');
    perform pg_temp.externa(h, 43, 'Paz ' || h, 90, 'cancelada');
    perform pg_temp.cirugia(h, 53, 43, 'realizada', jsonb_build_object('estancia_id', null, 'origen', 'urgencia', 'entrada_quirofano', now() - interval '90 days'));
    perform pg_temp.lugar(h, 43, 43, v_mes - 4, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.cayo(h, 43, 43, 43, jsonb_build_object('resuelta_en', now(), 'operada_en_id', 53));
    perform pg_temp.externa(h, 44, 'Quim ' || h, 90, 'cancelada');
    perform pg_temp.lugar(h, 44, 44, v_mes - 5, jsonb_build_object('liberada_en', now(), 'liberada_motivo', 'suspendida'));
    perform pg_temp.cayo(h, 44, 44, 44, jsonb_build_object('resuelta_en', now(), 'cuenta_en_estadistica', false));
  end loop;
end $$;
set local session_replication_role = origin;

grant execute on all functions in schema pg_temp to public;

-- ── 1. Cada jefe, y su suplente, lo de su servicio ───────────────────────────────────────────────
set local role authenticated;
do $$
declare
  h text;
  quien text;
  r jsonb;
  x jsonb;
  v_hoy date;
  v_mes date;
begin
  foreach h in array array['a', 'b', 'e'] loop
    v_hoy := pg_temp.hoy(case h when 'e' then 'a' else h end);
    v_mes := date_trunc('month', v_hoy)::date;
    foreach quien in array array['jefe', 'suplente'] loop
      perform pg_temp.entrar(h, quien);
      r := pg_temp.r();
      assert r ->> 'hoy' = v_hoy::text and r ->> 'mes' = v_mes::text and r ->> 'prolongada_dias' = '7' and r ->> 'servicio' = 'Servicio ' || h, r::text;
      -- Más de 7, no 7; primero quien lleva más.
      assert pg_temp.nombres(r -> 'piso', 'prolongada') = format('Gil %1$s, Caro %1$s, Iris %1$s, Diana %1$s, Beto %1$s', h), pg_temp.nombres(r -> 'piso', 'prolongada');
      assert pg_temp.nombres(r -> 'piso', 'espera') = format('Gil %1$s, Diana %1$s, Ana %1$s, Jade %1$s', h), pg_temp.nombres(r -> 'piso', 'espera');
      assert pg_temp.nombres(r -> 'externa') = format('Hugo %1$s, Zoe %1$s, Ines %1$s', h), pg_temp.nombres(r -> 'externa');
    end loop;

    x := pg_temp.uno(r -> 'piso', 'Beto ' || h);
    assert x ->> 'estado' = 'alta_demorada' and x ->> 'estado_motivo' = 'Sin ambulancia' and not x ? 'espera_desde' and x ->> 'medico' = 'Medico Base a' and x ->> 'dias' = '8', x::text;
    assert (x ->> 'demorada')::boolean and not (pg_temp.uno(r -> 'piso', 'Diana ' || h) ->> 'demorada')::boolean, x::text;
    x := pg_temp.uno(r -> 'piso', 'Iris ' || h);
    assert x ->> 'estado' = 'listo_para_alta' and (x ->> 'demorada')::boolean, x::text;
    x := pg_temp.uno(r -> 'piso', 'Jade ' || h);
    assert x -> 'faltan' = '[]' and x ->> 'estado' = 'en_evolucion', x::text;
    x := pg_temp.uno(r -> 'externa', 'Zoe ' || h);
    assert (x ->> 'urgencia')::boolean and x ->> 'edad' = '33' and x ->> 'espera_desde' = (v_hoy - 6)::text and x -> 'estudios_faltan' = '[]' and x -> 'vencidos' = '[]', x::text;
    assert pg_temp.uno(r -> 'hechas', 'Yago ' || h) ->> 'edad' = '44', r ->> 'hechas';
    x := pg_temp.uno(r -> 'piso', 'Caro ' || h);
    assert x ->> 'fecha_cirugia' = (v_hoy + 3)::text and not (x ->> 'espera')::boolean, x::text;
    x := pg_temp.uno(r -> 'piso', 'Diana ' || h);
    assert x ->> 'suspendida' = 'Placa de prueba' and x ->> 'procedimiento' = 'Clavo de prueba' and x ->> 'espera_desde' = (v_hoy - 9)::text, x::text;
    x := pg_temp.uno(r -> 'piso', 'Ana ' || h);
    assert jsonb_array_length(x -> 'faltan') > 0 and x -> 'diagnostico' ->> 'texto' = 'Fractura de prueba' and x -> 'diagnostico' ->> 'lado' = 'derecho', x::text;
    x := pg_temp.uno(r -> 'piso', 'Gil ' || h);
    assert x ->> 'espera_desde' = (v_hoy - 3)::text and x ->> 'dias' = '20', x::text;
    x := pg_temp.uno(r -> 'externa', 'Hugo ' || h);
    assert x -> 'vencidos' = '["laboratorios"]' and (x ->> 'incapacidad_dias')::int > 0 and x ->> 'espera_desde' = (v_hoy - 30)::text, x::text;
    x := pg_temp.uno(r -> 'externa', 'Ines ' || h);
    assert x -> 'vencidos' = '[]' and x -> 'incapacidad_dias' = 'null' and x -> 'material' = 'null', x::text;

    -- El mes: por el día en que se operó, o el de su lugar.
    assert pg_temp.uno(r -> 'hechas', 'Lena ' || h) ->> 'fecha' = v_mes::text and pg_temp.uno(r -> 'hechas', 'Mara ' || h) is null, r ->> 'hechas';
    assert pg_temp.nombres(r -> 'suspendidas') = 'Diana ' || h, r ->> 'suspendidas';
    x := pg_temp.uno(r -> 'suspendidas', 'Diana ' || h);
    assert x -> 'nueva_fecha' = 'null' and not (x ->> 'cancelada')::boolean and x ->> 'causa_texto' = 'Falta de insumos' and x ->> 'que_falta' = 'Placa de prueba', x::text;

    r := pg_temp.r(v_mes - 1);
    assert r ->> 'mes' = date_trunc('month', v_mes - 1)::date::text;
    assert pg_temp.nombres(r -> 'suspendidas') = format('Nora %1$s, Omar %1$s, Paz %1$s', h), pg_temp.nombres(r -> 'suspendidas');
    assert pg_temp.uno(r -> 'suspendidas', 'Nora ' || h) ->> 'nueva_fecha' = (v_hoy + 7)::text;
    assert (pg_temp.uno(r -> 'suspendidas', 'Omar ' || h) ->> 'cancelada')::boolean;
    x := pg_temp.uno(r -> 'suspendidas', 'Paz ' || h);
    assert not (x ->> 'cancelada')::boolean and x ->> 'nueva_fecha' is not null, x::text;
    x := pg_temp.uno(r -> 'hechas', 'Mara ' || h);
    assert x ->> 'fecha' = (v_mes - 1)::text and x ->> 'turno' = 'vespertino' and not (x ->> 'urgencia')::boolean and x ->> 'sala' is not null, x::text;
    assert pg_temp.uno(r -> 'hechas', 'Lena ' || h) is null;
    x := pg_temp.uno(pg_temp.r(v_hoy - 3) -> 'hechas', 'Gil ' || h);
    assert (x ->> 'urgencia')::boolean and x ->> 'procedimiento' = 'Aseo de prueba' and x ->> 'fecha' = (v_hoy - 3)::text, x::text;

    assert pg_temp.error_de(format('select app.reportes_del_jefe(%L)', (v_mes + interval '1 month')::date)) = '22023', 'todavía no llega ese mes';
  end loop;
end $$;

-- ── 2. Nadie más ─────────────────────────────────────────────────────────────────────────────────
do $$
declare quien text;
begin
  foreach quien in array array['moderador', 'medico_base', 'residente', 'colegiada', 'proveedor', 'computadora'] loop
    perform pg_temp.entrar('a', quien);
    assert pg_temp.error_de('select app.reportes_del_jefe()') = '42501', quien;
  end loop;
end $$;
set local role anon;
do $$ begin assert pg_temp.error_de('select app.reportes_del_jefe()') = '42501'; end $$;
reset role;

-- ── 3. El umbral es el de Configuración ──────────────────────────────────────────────────────────
update public.configuracion_servicio set umbrales = umbrales || '{"estancia_prolongada_dias": 10}' where servicio_id = pg_temp.id_de('a');
select pg_temp.entrar('a', 'jefe');
do $$ begin assert pg_temp.nombres(pg_temp.r() -> 'piso', 'prolongada') = 'Gil a, Caro a, Iris a', pg_temp.nombres(pg_temp.r() -> 'piso', 'prolongada'); end $$;
select pg_temp.entrar('b', 'jefe');
do $$ begin assert pg_temp.nombres(pg_temp.r() -> 'piso', 'prolongada') = 'Gil b, Caro b, Iris b, Diana b, Beto b'; end $$;
rollback;
