-- 1476 · «Retirar por error» y «Anular ingreso» también quitan la cirugía, y «Regresar al censo» la devuelve. Dos hospitales: Ana
-- (jefa) y Beto (suplente) del A; Carla (jefa) del B. Piso todavía no llama estas piezas: pg_temp.retira y pg_temp.restituye hacen
-- su guardado (el ingreso invalidado y la pieza, juntos). Todo ficticio.
--  1. La pedida dentro del ingreso. 2. La de consulta externa. 3. Si alguien la cambió mientras tanto. 4. La urgencia.
--  5. Hora pasada. 6. Ya suspendida, en lista de espera y realizada. 7. Lo que se pide mal y la vecina.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/egreso_con_cirugia.sql

create function pg_temp.retira(est uuid, tipo text default 'error') returns jsonb language plpgsql as $$
begin
  update public.pendientes set estado = 'cancelado', cerrado_en = now(), cerrado_por = app.personal_actual(), cierre_decision = 'no_aplica',
         cierre_nota = 'Registro retirado por error' where estancia_id = est and estado = 'abierto';
  update public.estancias set egreso_en = now(), egreso_tipo = 'registro_invalido', invalidada_en = now(), invalidada_tipo = tipo::public.invalidacion_estancia,
         invalidada_motivo = 'De prueba', invalidada_por = app.personal_actual() where id = est;
  return app.egreso_quitar_cirugias(est, 'registro_error');
end $$;
create function pg_temp.restituye(est uuid) returns jsonb language plpgsql as $$
begin
  perform app.fn_restituir_estancia(est);
  return app.egreso_regresar_cirugias(est);
end $$;
insert into t select 'c-otra' || x, pg_temp.externa('a', x, '47.09', 'De prueba') from generate_series(7, 8) x;
create function pg_temp.pedido(n text) returns text language sql as $$
  select concat_ws('|', m.nombre, m.estado, case when m.anulada_en is null then 'vivo' else 'cancelado' end)
    from public.solicitudes_material m where m.cirugia_id = pg_temp.t('c-' || n) $$;
create function pg_temp.pide(n text) returns void language sql as $$
  insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre, estado, solicitada_por, confirmada_en, confirmada_por, confirmada_via)
    select c.unidad_id, c.servicio_id, 'piso', c.id, c.estancia_id, 'Clavo', 'confirmado', pg_temp.k('p-ana'), now(), pg_temp.k('p-ana'), 'jefe'
      from public.cirugias c where c.id = pg_temp.t('c-' || n) $$;
-- Una de consulta externa, ya programada y con material, que se liga al ingreso con la función de Piso.
create function pg_temp.con_externa(n text, cola text, d integer, en_piso boolean default false) returns uuid language plpgsql as $$
declare e uuid := pg_temp.interna(n);
begin
  perform pg_temp.guardar('c-' || n, pg_temp.t('c-' || cola));
  if en_piso then  -- pedido en Piso antes de ligarla: espera cirugía, cuelga solo del ingreso
    perform app.fn_pedir_material_simple(e, 'Clavo');
  else
    perform pg_temp.pide(n);
  end if;
  perform pg_temp.guardar('p-' || n, pg_temp.ocupa(cola, 'propia-a', d, 'matutino', 1));
  set local session_replication_role = replica;
  update public.cirugias set paciente_id = (select paciente_id from public.estancias where id = e) where id = pg_temp.t('c-' || n);
  set local session_replication_role = origin;
  perform pg_temp.soy('ana');
  perform app.fn_ligar_cirugia(e, pg_temp.t('c-' || n));
  return e;
end $$;
create function pg_temp.de(n text) returns text language sql as $$
  select coalesce((select t.n from t where t.id = c.estancia_id and t.n like 'e-%'), 'suelta') from public.cirugias c where c.id = pg_temp.t('c-' || n) $$;
create function pg_temp.urgencia(n text, est uuid, entro boolean) returns uuid language plpgsql as $$
declare e public.estancias; c uuid;
begin
  select * into e from public.estancias where id = est;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, procedimiento_planeado_cie9, procedimiento_planeado_texto)
    values (e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'urgencia', case when entro then 'programada' else 'en_cola' end::public.estado_cirugia,
            '79.66', 'Lavado ' || n) returning id into c;
  insert into public.cirugia_urgencias (unidad_id, servicio_id, cirugia_id, motivo, entrada_en, guardia, solicitada_por, folio_texto, clave_idempotencia)
    values (e.unidad_id, e.servicio_id, c, 'fractura_expuesta', now(), app.guardia_de_la_unidad(e.unidad_id, now()), app.personal_actual(),
            'UR-260101-' || lpad(nextval('pg_temp.n')::text, 3, '0'), gen_random_uuid());
  return pg_temp.guardar('c-' || n, c);
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 1. La pedida dentro del ingreso: cancelada, sin contar como suspendida, y a su lugar al regresar ──
do $$
declare e uuid; r jsonb; antes text; tipo text; s public.cirugia_suspensiones; n text;
begin
  foreach tipo in array array['error', 'anulado'] loop
    foreach n in array array['propia-a', 'sala-a'] loop
      e := pg_temp.programado(n || tipo, n, 1, case tipo when 'error' then 'matutino' else 'vespertino' end, 1);
      n := n || tipo;
      perform pg_temp.pide(n);
      antes := pg_temp.esta(n);
      perform pg_temp.soy('beto');
      assert app.egreso_cirugias(e) #>> '{cirugias,0,origen}' = 'piso';
      r := pg_temp.retira(e, tipo);
      assert r #>> '{quitadas,0,tipo}' = 'cancelada' and r #>> '{quitadas,0,motivo}' = 'Registro por error'
         and r #> '{quitadas,0,material}' = '{"que": "Clavo", "cancelado": true}' and r -> 'separadas' = '[]', r::text;
      assert pg_temp.esta(n) = 'libre|cancelada|0' and pg_temp.pedido(n) = 'Clavo|confirmado|cancelado' and pg_temp.de(n) = 'e-' || n, pg_temp.esta(n);
      select * into s from public.cirugia_suspensiones x where x.cirugia_id = pg_temp.t('c-' || n);
      assert s.causa = 'egreso_registro_error' and s.registrada_por = pg_temp.k('p-beto') and app.causa_con_grupo(s.causa) = 'Registro por error';
      assert pg_temp.aviso(n) like 'Cirugía cancelada: %Registro por error. Quedó libre: %', pg_temp.aviso(n);
      assert not app.cola_suspendidas() @> jsonb_build_array(jsonb_build_object('cirugia_id', pg_temp.t('c-' || n)));
      assert pg_temp.falla(format('update public.cirugias set estado = ''en_cola'' where id = %L', pg_temp.t('c-' || n))) ->> 'pista' = 'paciente_egresado';
      -- Repetido no cambia nada.
      r := app.egreso_quitar_cirugias(e, 'registro_error');
      assert (r ->> 'repetido')::boolean and (select count(*) from public.cirugia_suspensiones x where x.cirugia_id = s.cirugia_id) = 1, r::text;

      perform pg_temp.soy('ana');
      r := pg_temp.restituye(e);
      assert pg_temp.resultado(r) = 'en_su_lugar|Regresó a su lugar' and r #> '{cirugias,0,material}' = '{"que": "Clavo", "resultado": "igual"}', r::text;
      assert pg_temp.esta(n) = antes and pg_temp.pedido(n) = 'Clavo|confirmado|vivo' and pg_temp.paciente(n) like 'programado|%', pg_temp.esta(n) || pg_temp.paciente(n);
      assert (select anulada_motivo from public.cirugia_suspensiones where id = s.id) = 'Regresó al censo' and pg_temp.aviso(n) = '-';
    end loop;
  end loop;

  -- Su lugar ya se ocupó: queda por programar y nunca se quita a la otra.
  e := pg_temp.programado('ocupado', 'propia-a', 2, 'matutino', 1);
  perform pg_temp.retira(e);
  perform pg_temp.ocupa('otra1', 'propia-a', 2, 'matutino', 1);
  perform pg_temp.soy('ana');
  assert pg_temp.resultado(pg_temp.restituye(e)) = 'por_programar|ocupado|Su lugar ya se ocupó: quedó por programar';
  assert pg_temp.esta('ocupado') = 'libre|en_cola|0' and pg_temp.esta('otra1') like 'Propia|+2|matutino|1|%|programada|0', pg_temp.esta('otra1');
end $$;

-- ── 2. La que ya venía de consulta externa conserva fecha, sala y material; solo se separa ───────────
do $$
declare e uuid; r jsonb; antes text; c uuid; nueva uuid; pr public.cirugia_preparacion;
begin
  e := pg_temp.con_externa('ext', 'otra2', 3);
  c := pg_temp.t('c-ext');
  antes := pg_temp.esta('ext');
  assert antes like 'Propia|+3|matutino|1|%|programada|0' and pg_temp.de('ext') = 'e-ext', antes;
  assert app.egreso_cirugias(e) #>> '{cirugias,0,origen}' = 'externa';
  perform pg_temp.cirugia('ext-piso', e, 'propia-a', 3, 'vespertino', 1);  -- y otra, pedida dentro del mismo ingreso
  r := pg_temp.retira(e);
  assert jsonb_array_length(r -> 'separadas') = 1 and (r #>> '{separadas,0,cirugia_id}')::uuid = c and r #>> '{separadas,0,fecha}' is not null
     and jsonb_array_length(r -> 'quitadas') = 1, r::text;
  assert pg_temp.esta('ext') = antes and pg_temp.de('ext') = 'suelta' and pg_temp.pedido('ext') = 'Clavo|confirmado|vivo'
     and pg_temp.esta('ext-piso') = 'libre|cancelada|0', pg_temp.esta('ext');
  assert not exists (select from public.cirugia_suspensiones where cirugia_id = c), 'no se registra como suspendida ni cancelada';
  assert pg_temp.aviso('ext') not like '%De prueba%', pg_temp.aviso('ext');
  assert (select x.abierta from app.solicitudes_servicio_cierres() x join public.solicitudes_externa y on y.id = x.solicitud_id where y.cirugia_id = c);
  -- Repetido contesta lo mismo.
  assert app.egreso_quitar_cirugias(e, 'registro_error') #>> '{separadas,0,cirugia_id}' = c::text;

  r := pg_temp.restituye(e);
  assert r #>> '{ligadas,0,resultado}' = 'ligada' and pg_temp.de('ext') = 'e-ext' and pg_temp.esta('ext') = antes
     and (select separada_estancia_id is null and separada_en is null from public.cirugias where id = c), r::text;
  assert app.egreso_regresar_cirugias(e) -> 'ligadas' = '[]', 'una sola vez';

  -- Se retiró y se ingresó bien otra vez: se liga al ingreso nuevo, y su preparación empieza de cero y es de ese ingreso.
  update public.cirugia_preparacion set ayuno_en = now(), ayuno_por = pg_temp.k('p-ana') where cirugia_id = c;
  perform pg_temp.retira(e);
  insert into public.estancias (unidad_id, servicio_id, paciente_id, via_ingreso, ingreso_en, diagnostico_cie10, diagnostico_texto, comorbilidades,
                                anticoagulante, requiere_protocolo, edad_al_ingreso, clave_idempotencia)
    select unidad_id, servicio_id, paciente_id, via_ingreso, now(), diagnostico_cie10, diagnostico_texto, comorbilidades, anticoagulante, requiere_protocolo, edad_al_ingreso, gen_random_uuid()
      from public.estancias where id = e returning id into nueva;
  perform app.fn_ligar_cirugia(nueva, c);
  select * into pr from public.cirugia_preparacion where cirugia_id = c;
  assert pr.estancia_id = nueva and pr.ayuno_en is null, to_jsonb(pr)::text;
  update public.estancias set egreso_en = now(), egreso_tipo = 'alta', egreso_medio = 'propios_medios' where id = nueva;
  r := pg_temp.restituye(e);
  assert r #>> '{ligadas,0,resultado}' = 'sin_cambio' and (select estancia_id from public.cirugias where id = c) = nueva, 'es del otro ingreso: ' || r::text;

  -- Un egreso de verdad la sigue quitando.
  e := pg_temp.con_externa('ext-sale', 'otra3', 4);
  r := pg_temp.egresa(e, 'no_quiere');
  assert r #>> '{quitadas,0,tipo}' = 'suspendida' and r -> 'separadas' = '[]' and pg_temp.esta('ext-sale') = 'libre|suspendida|1', r::text;
end $$;

-- ── 2 bis. El material que se pidió en Piso y todavía esperaba cirugía se va con la de consulta externa ──
create function pg_temp.le_toca(n text) returns text language sql as $$
  select concat_ws('|', (z.m).nombre, (z.m).estado) from app.material_destino(pg_temp.k('sa'), pg_temp.k('ua'), pg_temp.t('c-' || n), null) z $$;
do $$
declare e uuid; n text; r jsonb;
begin
  foreach n in array array['espera', 'espera-cola'] loop
    e := pg_temp.con_externa(n, case n when 'espera' then 'otra7' else 'otra8' end, case n when 'espera' then 15 else 16 end, n = 'espera');
    if n = 'espera-cola' then  -- sin fecha, y el material pedido después
      update public.solicitudes_material set anulada_en = now() where cirugia_id = pg_temp.t('c-' || n);
      perform app.fn_ms_desprogramar(pg_temp.t('p-' || n), null, (select app.programacion_vista(p) - 'tiempo' from public.programaciones_quirofano p where p.id = pg_temp.t('p-' || n)));
      perform app.fn_pedir_material_simple(e, 'Clavo');
    end if;
    assert pg_temp.le_toca(n) = 'Clavo|solicitado' and exists (select from public.solicitudes_material x where x.estancia_id = e and x.cirugia_id is null and x.anulada_en is null), n;
    r := pg_temp.retira(e);
    assert jsonb_array_length(r -> 'separadas') = 1 and pg_temp.de(n) = 'suelta' and pg_temp.le_toca(n) = 'Clavo|solicitado', n || ': perdió su material ' || r::text;
    perform pg_temp.restituye(e);
    assert pg_temp.de(n) = 'e-' || n and pg_temp.le_toca(n) = 'Clavo|solicitado'
       and (select count(*) from public.solicitudes_material x where x.estancia_id = e and x.anulada_en is null) = 1, n || ' al regresar';
  end loop;
end $$;

-- ── 3. Lo que alguien cambió mientras tanto se respeta ───────────────────────────────────────────────
do $$
declare e uuid; r jsonb;
begin
  -- Le cambiaron la fecha: se liga con la nueva.
  e := pg_temp.con_externa('movida', 'otra4', 5);
  perform pg_temp.retira(e, 'anulado');
  perform pg_temp.soy('beto');
  perform app.fn_ms_mover(pg_temp.t('p-movida'), null, pg_temp.t('propia-a'), pg_temp.dia('ua') + 8, 'matutino', 1::smallint,
                          p_visto => (select app.programacion_vista(p) - 'tiempo' from public.programaciones_quirofano p where p.id = pg_temp.t('p-movida')));
  perform pg_temp.soy('ana');
  r := pg_temp.restituye(e);
  assert r #>> '{ligadas,0,resultado}' = 'ligada' and pg_temp.de('movida') = 'e-movida' and pg_temp.esta('movida') like 'Propia|+8|%|programada|0', pg_temp.esta('movida');
  assert (select fecha_cirugia from public.cirugia_preparacion where cirugia_id = pg_temp.t('c-movida')) = pg_temp.dia('ua') + 8;

  -- La cancelaron: ya no se liga.
  e := pg_temp.con_externa('cancelada', 'otra5', 9);
  perform pg_temp.retira(e);
  perform app.fn_suspender(pg_temp.t('c-cancelada'), 'cancelada', 'negativa_paciente');
  r := pg_temp.restituye(e);
  assert r #>> '{ligadas,0,resultado}' = 'sin_cambio' and pg_temp.de('cancelada') = 'suelta' and pg_temp.esta('cancelada') = 'libre|cancelada|0', r::text;
end $$;

-- ── 4. La urgencia de ese ingreso: cancelada y fuera de la guardia; al regresar, como estaba ─────────
do $$
declare e uuid := pg_temp.interna('urg'); r jsonb;
begin
  perform pg_temp.urgencia('urg', e, true);
  perform pg_temp.pide('urg');
  assert (app.egreso_cirugias(e) ->> 'por_cerrar')::boolean;
  assert pg_temp.falla(format('select pg_temp.egresa(%L, ''traslado'')', e)) ->> 'pista' = 'cirugia_por_cerrar', 'el egreso de verdad se detiene';
  r := pg_temp.retira(e, 'anulado');
  assert pg_temp.esta('urg') = 'libre|cancelada|0' and pg_temp.pedido('urg') = 'Clavo|confirmado|cancelado', r::text;
  assert (select anulada_en is not null from public.cirugia_urgencias where cirugia_id = pg_temp.t('c-urg'));
  assert position(pg_temp.t('c-urg')::text in app.urgencias_de_la_guardia()::text) = 0;
  assert pg_temp.falla(format('update public.cirugia_urgencias set anulada_en = null, anulada_motivo = null where cirugia_id = %L', pg_temp.t('c-urg'))) ->> 'codigo' = 'P0001';
  r := pg_temp.restituye(e);
  assert pg_temp.resultado(r) = 'en_su_lugar|Regresó como estaba' and pg_temp.esta('urg') = 'libre|programada|0' and pg_temp.pedido('urg') = 'Clavo|confirmado|vivo', r::text || pg_temp.pedido('urg');
  assert (select anulada_en is null from public.cirugia_urgencias where cirugia_id = pg_temp.t('c-urg'))
     and position(pg_temp.t('c-urg')::text in app.urgencias_de_la_guardia()::text) > 0;

  -- La que todavía no entraba vuelve a quedar en espera.
  e := pg_temp.interna('urg2');
  perform pg_temp.urgencia('urg2', e, false);
  perform pg_temp.retira(e);
  assert pg_temp.resultado(pg_temp.restituye(e)) = 'por_programar|sin_lugar|No tenía fecha: quedó por programar' and pg_temp.esta('urg2') = 'libre|en_cola|0', pg_temp.esta('urg2');
end $$;

-- ── 5. Su hora ya pasó: no se detiene, y regresa a su lugar si nadie más lo ocupó ────────────────────
do $$
declare e uuid; antes text;
begin
  e := pg_temp.interna('tarde');
  perform pg_temp.cirugia('tarde', e, 'propia-a', 0, 'nocturno', 1, 60, now() - interval '3 hours');
  antes := pg_temp.esta('tarde');
  assert pg_temp.retira(e) #>> '{quitadas,0,tipo}' = 'cancelada' and pg_temp.esta('tarde') = 'libre|cancelada|0';
  assert pg_temp.resultado(pg_temp.restituye(e)) = 'en_su_lugar|Regresó a su lugar' and pg_temp.esta('tarde') = antes, pg_temp.esta('tarde');
  perform pg_temp.retira(e);
  perform pg_temp.cirugia('tarde-otra', pg_temp.interna('tarde-otra'), 'propia-a', 0, 'nocturno', 1, 60, now() - interval '3 hours');
  assert pg_temp.resultado(pg_temp.restituye(e)) like 'por_programar|ocupado|%' and pg_temp.esta('tarde') = 'libre|en_cola|0', pg_temp.esta('tarde');
  -- Pasó mientras estaba retirado: queda por programar.
  e := pg_temp.interna('luego');
  perform pg_temp.cirugia('luego', e, 'sala-a', 0, 'nocturno', 1, 60, now() + interval '2 minutes');
  perform pg_temp.retira(e);
  set local session_replication_role = replica;
  update public.programaciones_quirofano set inicio = now() - interval '1 minute', liberada_en = now() - interval '5 minutes' where id = pg_temp.t('p-luego');
  set local session_replication_role = origin;
  assert pg_temp.resultado(pg_temp.restituye(e)) like 'por_programar|ya_paso|%', pg_temp.esta('luego');
end $$;

-- ── 6. Ya suspendida, en lista de espera y realizada ─────────────────────────────────────────────────
do $$
declare e uuid; r jsonb; v_lista text := '[{"cirugia_id": "%s"}]';
begin
  -- Pedida dentro: su suspensión de antes no cambia; sale de «Suspendidas» y regresa. La de consulta externa sigue ahí.
  e := pg_temp.programado('susp', 'propia-a', 10, 'matutino', 1);
  perform app.fn_suspender(pg_temp.t('c-susp'), 'suspendida', 'falta_insumos');
  r := pg_temp.retira(e);
  assert r #>> '{ya_suspendidas,0,resultado}' = 'fuera' and r -> 'quitadas' = '[]' and not app.cola_suspendidas() @> format(v_lista, pg_temp.t('c-susp'))::jsonb, r::text;
  r := pg_temp.restituye(e);
  assert r #>> '{ya_suspendidas,0,resultado}' = 'en_suspendidas' and app.cola_suspendidas() @> format(v_lista, pg_temp.t('c-susp'))::jsonb and pg_temp.esta('susp') = 'libre|suspendida|1', r::text;
  e := pg_temp.con_externa('susp-ext', 'otra6', 11);
  perform app.fn_suspender(pg_temp.t('c-susp-ext'), 'suspendida', 'falta_insumos');
  r := pg_temp.retira(e);
  assert jsonb_array_length(r -> 'separadas') = 1 and r -> 'ya_suspendidas' = '[]' and pg_temp.de('susp-ext') = 'suelta'
     and app.cola_suspendidas() @> format(v_lista, pg_temp.t('c-susp-ext'))::jsonb, r::text;
  assert pg_temp.restituye(e) #>> '{ligadas,0,resultado}' = 'ligada' and pg_temp.esta('susp-ext') = 'libre|suspendida|1';

  -- En lista de espera, sin fecha.
  e := pg_temp.programado('cola', 'propia-a', 12, 'matutino', 1);
  perform app.fn_ms_desprogramar(pg_temp.t('p-cola'), null, (select app.programacion_vista(p) - 'tiempo' from public.programaciones_quirofano p where p.id = pg_temp.t('p-cola')));
  assert pg_temp.retira(e) #>> '{quitadas,0,tipo}' = 'cancelada' and pg_temp.esta('cola') = 'libre|cancelada|0', pg_temp.esta('cola');
  assert pg_temp.resultado(pg_temp.restituye(e)) = 'por_programar|sin_lugar|No tenía fecha: quedó por programar' and pg_temp.esta('cola') = 'libre|en_cola|0';

  -- Realizada: retirar por error no la toca; anular el ingreso separa la que no se pidió desde Piso, y regresa con él.
  e := pg_temp.interna('hecha');
  perform pg_temp.urgencia('hecha', e, true);
  update public.cirugias set estado = 'realizada', cerrada_en = now(), entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
   where id = pg_temp.t('c-hecha');
  perform pg_temp.retira(e);
  assert pg_temp.de('hecha') = 'e-hecha' and pg_temp.esta('hecha') = 'libre|realizada|0';
  perform pg_temp.restituye(e);
  assert pg_temp.retira(e, 'anulado') -> 'separadas' <> '[]' and pg_temp.de('hecha') = 'suelta' and pg_temp.esta('hecha') = 'libre|realizada|0';
  assert pg_temp.restituye(e) #>> '{ligadas,0,resultado}' = 'ligada' and pg_temp.de('hecha') = 'e-hecha';
end $$;

-- ── 7. Lo que se pide mal y la vecina ────────────────────────────────────────────────────────────────
do $$
declare e uuid; b uuid; antes text;
begin
  e := pg_temp.programado('mal', 'propia-a', 13, 'matutino', 1);
  b := pg_temp.programado('vecina', 'propia-b', 13, 'matutino', 1, 'b');
  antes := pg_temp.esta('vecina');
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format('select pg_temp.egresa(%L, ''registro_error'')', e)) ->> 'pista' = 'sin_egreso', 'no es motivo de un egreso de verdad';
  assert pg_temp.falla(format('select app.egreso_quitar_cirugias(%L, ''registro_error'')', e)) ->> 'pista' = 'sin_egreso';
  update public.estancias set egreso_en = now(), egreso_tipo = 'registro_invalido', invalidada_en = now(), invalidada_tipo = 'error',
         invalidada_motivo = 'De prueba', invalidada_por = pg_temp.k('p-ana') where id = e;
  assert pg_temp.falla(format('select app.egreso_quitar_cirugias(%L, ''traslado'')', e)) ->> 'pista' = 'sin_egreso', 'al retirado no le toca otro motivo';
  assert pg_temp.falla(format('select app.egreso_regresar_cirugias(%L)', e)) ->> 'pista' = 'sigue_egresado';
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format('select app.egreso_quitar_cirugias(%L, ''registro_error'')', e))
     and pg_temp.no_la_ve(format('select app.egreso_regresar_cirugias(%L)', e));
  perform pg_temp.soy('ana');
  perform app.egreso_quitar_cirugias(e, 'registro_error');
  perform pg_temp.restituye(e);
  assert pg_temp.esta('vecina') = antes, 'la del otro hospital sigue igual';
  -- Ni la marca puede apuntar a un ingreso de otro servicio.
  assert pg_temp.falla(format('update public.cirugias set separada_estancia_id = %L, separada_en = now() where id = %L', b, pg_temp.t('c-mal'))) ->> 'codigo' = '23503';
end $$;
rollback;
