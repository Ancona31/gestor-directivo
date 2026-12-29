-- 1484 · Una cirugía ya realizada no tiene requisitos por cumplir, con dos hospitales y dos servicios (lib/quirofano_mover.sql).
-- Ana es jefa de Ortopedia y modera; Carla, la vecina. Una internada, dos de consulta externa con estudios vencidos (una con
-- material sin confirmar) y la externa de la vecina, también vencida. Antes de cerrarlas dicen lo que les falta; operadas, no;
-- al anular el cierre se revisan como antes. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into t select 'x' || n, pg_temp.externa('a', n, '47.09', 'De prueba') from generate_series(1, 2) n;
insert into t values ('v1', pg_temp.externa('b', 1, '47.09', 'De prueba'));
do $$
declare e uuid; p record; h text; c text;
begin
  perform pg_temp.soy('ana');
  e := (app.fn_ingresar_paciente(gen_random_uuid(), 'Internada Ficticia', 'urgencias', p_nss => '9801576001', p_agregado => '1M1990OR',
         p_diagnostico_cie10 => 'S52.5', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'izquierdo', p_sin_alergias_conocidas => true,
         p_requiere_protocolo => true) ->> 'estancia_id')::uuid;
  perform app.fn_capturar_laboratorios(p_estancia => e, p_hb => 13.1, p_tp_seg => 12, p_plaquetas => 240000, p_tomado_en => now());
  perform app.fn_capturar_valoracion(p_estancia => e, p_tipo => 'vpa', p_resultado => 'apto');
  for p in select id from public.pendientes where estancia_id = e and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
    perform app.fn_decidir_pendiente(p.id, 'hecho');
  end loop;
  perform pg_temp.guardar('e1', e);
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    select x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', '47.09', 'De prueba' from public.estancias x where x.id = e returning id into e;
  perform pg_temp.guardar('i1', e);
  foreach c in array array['i1', 'x1', 'x2', 'v1'] loop
    h := case c when 'v1' then 'b' else 'a' end;
    perform pg_temp.soy(case h when 'a' then 'ana' else 'carla' end);
    if c = 'i1' then
      perform app.fn_ms_programar('estancia', pg_temp.t('e1'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, p_festivo_ok => true);
    else
      perform app.fn_ms_programar('cirugia', pg_temp.t(c), pg_temp.t('propia-' || h), pg_temp.dia('u' || h), case when c = 'x2' then 'vespertino' else 'matutino' end::public.turno_quirurgico, case c when 'x1' then 2 else 1 end::smallint, p_festivo_ok => true);
    end if;
  end loop;
end $$;
-- Pasan los días: su fecha fue ayer y los estudios de las externas ya vencieron.
set local session_replication_role = replica;
update public.programaciones_quirofano p set fecha = h.ayer, inicio = p.inicio - (p.fecha - h.ayer) * interval '1 day',
       fin = p.fin - (p.fecha - h.ayer) * interval '1 day'
  from (select u.id, app.hoy_de_la_unidad(u.id) - 1 as ayer from public.unidades u) h where h.id = p.unidad_id;
update public.solicitudes_externa set labs_fecha = current_date - 400, vpo_fecha = current_date - 400, vpa_fecha = current_date - 400;
update public.cirugias set requiere_material = true where id = pg_temp.t('x2');
set local session_replication_role = origin;

-- Lo que contestan la mesa y «Mi servicio» de ella: si está completa, cuántas cosas le faltan, los avisos y si ya se operó.
create function pg_temp.dice(c text) returns text language sql security definer as $$
  select concat_ws('|', j #>> '{protocolo,completo}', jsonb_array_length(j #> '{protocolo,falta}') > 0, j #>> '{protocolo,material}',
                   j ->> 'avisos' ~ 'Ya no está lista|Material', j ->> 'operada',
                   jsonb_array_length(m -> 'protocoloIncompleto') > 0, m ->> 'estadoChip')
    from public.programaciones_quirofano p, app.mesa_cirugia_json(p, true) j, app.ms_cirugia_json_1204(p, true) m
   where p.cirugia_id = pg_temp.t(c) and p.liberada_en is null $$;
create function pg_temp.cierra(c text, quien text, mas jsonb) returns text language sql as $$
  select app.fn_cerrar_cirugia(pg_temp.t(c), jsonb_build_object('fue_la_planeada', true, 'complicaciones', false, 'sangrado_ml', 50,
    'entrada', now() - interval '26 hours', 'salida', now() - interval '25 hours', 'cirujano_id', pg_temp.k(quien), 'mayor', false,
    'herida', 'limpia') || mas) ->> 'estado' $$;
create function pg_temp.juicio(u text, tipo text, c text) returns jsonb language sql security definer as
  $$ select app.mesa_protocolo(pg_temp.k(u), tipo, pg_temp.t(c)) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare antes jsonb := '{}'; c text; j jsonb;
begin
  -- Sin operar: la internada va programada con su protocolo completo; a las externas les faltan sus estudios.
  assert pg_temp.dice('i1') = 'true|f|no_requiere|f|false|f|programada', pg_temp.dice('i1');
  assert pg_temp.dice('x1') = 'false|t|no_requiere|t|false|t|programada', pg_temp.dice('x1');
  assert pg_temp.dice('x2') = 'false|t|sin_confirmar|t|false|t|programada', pg_temp.dice('x2');
  assert pg_temp.dice('v1') = 'false|t|no_requiere|t|false|t|programada', pg_temp.dice('v1');
  foreach c in array array['i1', 'x1', 'x2', 'v1'] loop antes := antes || jsonb_build_object(c, pg_temp.dice(c)); end loop;

  -- Operadas: completas y sin avisos, aunque la internada siga en evolución y los estudios estén vencidos.
  perform pg_temp.soy('ana');
  assert pg_temp.cierra('i1', 'p-ana', '{"sale": "en_evolucion", "razon": "peticion_base", "razon_texto": "Vigilar herida"}') = 'realizada';
  assert pg_temp.cierra('x1', 'p-ana', '{"destino": "casa"}') = 'realizada' and pg_temp.cierra('x2', 'p-ana', '{"destino": "casa"}') = 'realizada';
  foreach c in array array['i1', 'x1', 'x2'] loop
    assert pg_temp.dice(c) = 'true|f|no_requiere|f|true|f|operada', c || ' ' || pg_temp.dice(c);
    j := pg_temp.juicio('ua', 'cirugia', c);
    assert j ->> 'estado' = 'realizada' and (j ->> 'servicio_id')::uuid = pg_temp.k('sa') and j ->> 'servicio_hospital_id' is not null, j::text;
    -- Desde el otro hospital no existe.
    assert pg_temp.juicio('ub', 'cirugia', c) = '{"existe": false}', c;
  end loop;
  -- Por la paciente sí se sigue diciendo lo suyo: ahí se habla de su siguiente cirugía.
  j := pg_temp.juicio('ua', 'estancia', 'e1');
  assert not (j ->> 'completo')::boolean and j ->> 'estado' = 'pendiente', j::text;
  -- Lo de la vecina no cambió.
  assert pg_temp.dice('v1') = antes ->> 'v1', pg_temp.dice('v1');

  -- Al anular el cierre se revisan como antes.
  foreach c in array array['i1', 'x1', 'x2'] loop
    perform app.fn_anular_cierre(pg_temp.t(c), 'Era de otro paciente');
    assert pg_temp.dice(c) = antes ->> c, c || ' ' || pg_temp.dice(c);
  end loop;

  -- La vecina cierra la suya.
  perform pg_temp.soy('carla');
  assert pg_temp.cierra('v1', 'p-carla', '{"destino": "casa"}') = 'realizada';
  assert pg_temp.dice('v1') = 'true|f|no_requiere|f|true|f|operada', pg_temp.dice('v1');
  assert pg_temp.dice('x1') = antes ->> 'x1';
end $$;
rollback;
