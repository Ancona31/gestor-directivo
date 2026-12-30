-- 1497 · «Retirar por error» y «Anular ingreso» también quitan la cirugía programada, con las funciones que llama la pantalla de
-- Piso. Dos hospitales (A: Ana, jefa; Beto, suplente; Dora, médica de base sin jefatura. B: Carla, la vecina). Todo ficticio.
--  1. Permisos. 2. Retirar, programar a otra en ese lugar y deshacer. 3. Anular: quién lo deshace y hasta cuándo. 4. Lo que no se
--  guarda: no se veía, cambió; todo o nada. Con la hora pasada, sí. 5. La de consulta externa. 6. La que ya estaba suspendida.
--  7. Repetido y las de antes. 8. No cuenta como suspendida. 9. El turno del rol. 10. La vecina. La urgencia, en la 977.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/internados_con_cirugia.sql

insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600003');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo, compartida, origen, recordado)
  values (pg_temp.k('dora'), pg_temp.k('sa'), pg_temp.k('ua'), 'personal', pg_temp.k('p-dora'), true, false, 'pin', true);

create function pg_temp.vistas(n text) returns jsonb language sql as $$
  select jsonb_build_object('vistas', (select coalesce(jsonb_agg(jsonb_build_object('cirugia_id', x -> 'cirugia_id', 'sala', x -> 'sala',
           'fecha', x -> 'fecha', 'hora', x -> 'hora', 'material', x -> 'material')), '[]')
    from jsonb_array_elements(app.cirugias_para_retirar(pg_temp.t('e-' || n)) -> 'cirugias') x)) $$;
create function pg_temp.retira(n text, vistas jsonb default null) returns jsonb language sql as $$
  select app.fn_retirar_del_censo(pg_temp.t('e-' || n), 'Se capturó dos veces', coalesce(vistas, pg_temp.vistas(n))) $$;
create function pg_temp.anula(n text, vistas jsonb default null) returns jsonb language sql as $$
  select app.fn_anular_ingreso(pg_temp.t('e-' || n), 'Prueba', coalesce(vistas, pg_temp.vistas(n))) $$;
create function pg_temp.deshace(n text, registro timestamptz default null) returns jsonb language sql as $$
  select app.fn_deshacer_registro_error(pg_temp.t('e-' || n), coalesce(registro, (select invalidada_en from public.estancias where id = pg_temp.t('e-' || n)))) $$;
-- Como si lo hubiera ingresado esa persona.
create function pg_temp.lo_ingreso(n text, quien text) returns void language sql security definer as $$
  update public.estancias set ingresado_por = pg_temp.k('p-' || quien) where id = pg_temp.t('e-' || n) $$;
create function pg_temp.hace(n text, cuanto interval) returns void language sql security definer as $$
  update public.estancias set invalidada_en = invalidada_en - cuanto where id = pg_temp.t('e-' || n) $$;
-- Una de consulta externa del mismo paciente, de antes de su ingreso.
create function pg_temp.externa_de(n text) returns uuid language sql security definer as $$
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, procedimiento_planeado_cie9, procedimiento_planeado_texto,
                               diagnostico_cie10, diagnostico_texto)
    select unidad_id, servicio_id, paciente_id, 'externa', '47.09', 'De prueba', 'S72.0', 'Fractura ficticia' from public.estancias
     where id = pg_temp.t('e-' || n) returning id $$;
create function pg_temp.ligar_a_mano(externa text, n text) returns void language sql security definer as $$
  update public.cirugias set estancia_id = pg_temp.t('e-' || n) where id = pg_temp.t('c-' || externa) $$;
create function pg_temp.operada(n text) returns void language sql security definer as $$
  update public.cirugias set estado = 'realizada', cerrada_en = now(), entrada_quirofano = now() - interval '2 hours', salida_quirofano = now() - interval '1 hour'
   where id = pg_temp.t('c-' || n) $$;
create function pg_temp.truena() returns trigger language plpgsql as $$ begin raise exception 'falla de prueba'; end $$;
grant execute on all functions in schema pg_temp to public;
insert into t select 'c-otra' || x, pg_temp.externa('a', x, '47.09', 'De prueba') from generate_series(1, 3) x;

-- ── 1. Permisos ──────────────────────────────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array['cirugias_para_retirar(uuid)', 'fn_retirar_del_censo(uuid, text, jsonb)',
                           'fn_anular_ingreso(uuid, text, jsonb)', 'fn_deshacer_registro_error(uuid, timestamptz)'] loop
    assert has_function_privilege('authenticated', 'app.' || f, 'execute') and not has_function_privilege('anon', 'app.' || f, 'execute'), f;
  end loop;
  foreach f in array array['registro_error_cirugias(uuid)', 'puede_deshacer_anulado(public.estancias)'] loop
    assert not has_function_privilege('authenticated', 'app.' || f, 'execute'), f;
  end loop;
end $$;

-- ── 2. Retirar, programar a otra en ese lugar y deshacer ─────────────────────────────────────────
do $$
declare r jsonb; antes text;
begin
  -- Sin cirugía: lo de siempre.
  perform pg_temp.interna('sin');
  r := pg_temp.retira('sin', '{"vistas": []}');
  assert r #> '{quirofano,quitadas}' = '[]' and not (r ->> 'repetida')::boolean, r::text;
  r := pg_temp.deshace('sin');
  assert r #> '{quirofano,cirugias}' = '[]' and (select egreso_en is null and invalidada_en is null from public.estancias where id = pg_temp.t('e-sin')), r::text;

  perform pg_temp.interna('ret', 'propia-a', 0);
  perform pg_temp.pide_material('ret', true);
  antes := pg_temp.esta('ret');
  r := pg_temp.retira('ret');
  assert r #> '{quirofano,quitadas,0,material}' = '{"que": "Placa ret", "cancelado": true}' and pg_temp.esta('ret') = 'libre|cancelada|egresado', r::text || pg_temp.esta('ret');
  r := pg_temp.deshace('ret');
  assert r #>> '{quirofano,cirugias,0,resultado}' = 'en_su_lugar' and pg_temp.esta('ret') = antes
     and r #>> '{quirofano,cirugias,0,material,resultado}' = 'igual', r::text;

  perform pg_temp.retira('ret');
  perform pg_temp.soy('beto');
  perform app.fn_ms_programar('cirugia', pg_temp.t('c-otra1'), pg_temp.t('propia-a'), pg_temp.dia('ua'), 'matutino', 1::smallint, false, 90,
                              null, null, null, true, true);
  perform pg_temp.soy('ana');
  r := pg_temp.deshace('ret');
  assert r #>> '{quirofano,cirugias,0,resultado}' = 'por_programar' and r #>> '{quirofano,cirugias,0,motivo}' = 'ocupado'
     and pg_temp.esta('ret') = 'libre|en_cola|en el censo', r::text;
  assert exists (select from public.programaciones_quirofano p where p.cirugia_id = pg_temp.t('c-otra1') and p.liberada_en is null), 'se quitó a la otra';

  -- La que espera fecha también se quita, se dice antes, y al deshacer vuelve a la lista.
  assert pg_temp.falla($q$select pg_temp.retira('ret', '{"vistas": []}')$q$) ->> 'pista' = 'cirugia_cambio';
  r := pg_temp.retira('ret');
  assert jsonb_array_length(r #> '{quirofano,quitadas}') = 1 and pg_temp.esta('ret') = 'libre|cancelada|egresado', r::text;
  r := pg_temp.deshace('ret');
  assert r #>> '{quirofano,cirugias,0,motivo}' = 'sin_lugar' and pg_temp.esta('ret') = 'libre|en_cola|en el censo', r::text;
end $$;

-- ── 3. Anular: quién lo deshace y hasta cuándo ───────────────────────────────────────────────────
do $$
declare r jsonb; antes text; q text;
begin
  perform pg_temp.interna('anu', 'propia-a', 1);
  perform pg_temp.lo_ingreso('anu', 'dora');
  antes := pg_temp.esta('anu');
  q := format('select app.fn_deshacer_registro_error(%L)', pg_temp.t('e-anu'));
  perform pg_temp.soy('dora');
  r := pg_temp.anula('anu');
  assert (r ->> 'se_deshace')::boolean and r ->> 'registro' is not null and jsonb_array_length(r #> '{quirofano,quitadas}') = 1
     and pg_temp.esta('anu') = 'libre|cancelada|egresado', r::text;
  r := pg_temp.deshace('anu');
  assert pg_temp.esta('anu') = antes and r #>> '{quirofano,cirugias,0,resultado}' = 'en_su_lugar', r::text;

  -- Pasado el plazo, solo el jefe.
  perform pg_temp.anula('anu');
  perform pg_temp.hace('anu', interval '16 minutes');
  assert pg_temp.falla(q) ->> 'codigo' = '42501' and pg_temp.esta('anu') = 'libre|cancelada|egresado';
  perform pg_temp.soy('ana');
  perform pg_temp.deshace('anu');
  assert pg_temp.esta('anu') = antes, pg_temp.esta('anu');

  -- Lo que anuló otra persona, o retiró el jefe, no lo deshace Dora. Tampoco retira.
  perform pg_temp.anula('anu');
  perform pg_temp.soy('dora');
  assert pg_temp.falla(q) ->> 'codigo' = '42501';
  perform pg_temp.soy('ana');
  perform pg_temp.deshace('anu');
  perform pg_temp.retira('anu');
  perform pg_temp.soy('dora');
  assert pg_temp.falla(q) ->> 'codigo' = '42501';
  perform pg_temp.soy('ana');
  perform pg_temp.deshace('anu');
  perform pg_temp.soy('dora');
  assert pg_temp.falla($q$select pg_temp.retira('anu')$q$) ->> 'codigo' = '42501' and pg_temp.esta('anu') = antes;
  -- El aviso de un registro anterior no deshace el de ahora.
  perform pg_temp.anula('anu');
  assert pg_temp.falla(format('select app.fn_deshacer_registro_error(%L, %L)', pg_temp.t('e-anu'), now() - interval '1 hour')) ->> 'pista' = 'otro_registro';
  -- Si ya volvió a ingresar, tampoco.
  perform pg_temp.soy('ana');
  insert into public.estancias (unidad_id, servicio_id, paciente_id, via_ingreso, ingreso_en, diagnostico_texto, clave_idempotencia, edad_al_ingreso)
    select unidad_id, servicio_id, paciente_id, via_ingreso, now(), diagnostico_texto, gen_random_uuid(), edad_al_ingreso from public.estancias where id = pg_temp.t('e-anu');
  assert pg_temp.falla(q) ->> 'codigo' = 'P0001' and pg_temp.esta('anu') = 'libre|cancelada|egresado';
end $$;

-- ── 4. Lo que no se guarda ───────────────────────────────────────────────────────────────────────
do $$
declare v jsonb; antes text;
begin
  perform pg_temp.interna('cam', 'propia-a', 2);
  antes := pg_temp.esta('cam');
  -- La pantalla no sabía que tenía cirugía: se dice, y así sale la tarjeta.
  assert pg_temp.falla($q$select pg_temp.retira('cam', '{"vistas": []}')$q$) ->> 'pista' = 'cirugia_cambio';
  assert pg_temp.falla($q$select pg_temp.anula('cam', '{"vistas": []}')$q$) ->> 'pista' = 'cirugia_cambio';
  v := jsonb_set(pg_temp.vistas('cam'), '{vistas,0,hora}', '"10:00"');
  assert pg_temp.falla(format('select pg_temp.retira(''cam'', %L)', v)) ->> 'pista' = 'cirugia_cambio';
  v := jsonb_set(pg_temp.vistas('cam'), '{vistas,0,cirugia_id}', to_jsonb(gen_random_uuid()));
  assert pg_temp.falla(format('select pg_temp.anula(''cam'', %L)', v)) ->> 'pista' = 'cirugia_cambio';
  -- Su material también se cancela: si cambió, tampoco. Una pantalla de antes no lo dice, y no se compara.
  v := jsonb_set(pg_temp.vistas('cam'), '{vistas,0,material}', '{"que": "Otro", "confirmado": false}');
  assert pg_temp.falla(format('select pg_temp.retira(''cam'', %L)', v)) ->> 'pista' = 'cirugia_cambio';
  assert pg_temp.falla(format('select pg_temp.anula(''cam'', %L)', v)) ->> 'pista' = 'cirugia_cambio';
  perform app.registro_error_revisar(app.registro_error_cirugias(pg_temp.t('e-cam')) -> 'cirugias', pg_temp.vistas('cam') #- '{vistas,0,material}');
  assert pg_temp.esta('cam') = antes;
  -- Todo o nada.
  execute 'create trigger zz_truena before insert on public.cirugia_suspensiones for each row execute function pg_temp.truena()';
  assert pg_temp.falla($q$select pg_temp.retira('cam')$q$) is not null and pg_temp.falla($q$select pg_temp.anula('cam')$q$) is not null;
  assert pg_temp.esta('cam') = antes;
  execute 'drop trigger zz_truena on public.cirugia_suspensiones';
  -- Su hora ya pasó y nadie la cerró: la tarjeta lo advierte, pero no se pide cerrarla.
  perform pg_temp.interna('hoy', 'sala-a', 0, now() - interval '1 hour');
  assert app.cirugias_para_retirar(pg_temp.t('e-hoy')) #>> '{cirugias,0,por_cerrar}' = 'true';
  perform pg_temp.retira('hoy');
  assert pg_temp.esta('hoy') = 'libre|cancelada|egresado', pg_temp.esta('hoy');
end $$;

-- ── 5. La de consulta externa, de antes del ingreso: se desliga y conserva su lugar ──────────────
do $$
declare r jsonb; m text; antes text; e uuid;
begin
  perform app.fn_ms_programar('cirugia', pg_temp.t('c-otra2'), pg_temp.t('propia-a'), pg_temp.dia('ua') + 1, 'matutino', 2::smallint, false, 90,
                              null, null, null, true, true);
  e := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Externa Ficticia 2', p_via_ingreso => 'consulta_externa',
    p_nss => '9801460002', p_agregado => '1M1990OR', p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura ficticia',
    p_medico_tratante_id => pg_temp.k('p-beto'), p_lado => 'derecho', p_requiere_protocolo => false, p_sin_alergias_conocidas => true) ->> 'estancia_id')::uuid;
  perform pg_temp.guardar('e-otra2', e);
  if (select estancia_id is null from public.cirugias where id = pg_temp.t('c-otra2')) then
    perform app.fn_ligar_cirugia(e, pg_temp.t('c-otra2'));
  end if;
  perform pg_temp.pide_material('otra2', true);
  antes := pg_temp.esta('otra2');
  assert antes like 'Propia|+1|%|programada|en el censo', antes;
  foreach m in array array['retira', 'anula'] loop
    r := app.cirugias_para_retirar(e);  -- nada que preguntar; se dice que conserva su lugar
    assert r -> 'cirugias' = '[]' and r #>> '{separadas,0,cirugia_id}' = pg_temp.t('c-otra2')::text and r #>> '{separadas,0,fecha}' is not null, r::text;
    execute format('select pg_temp.%s(''otra2'', ''{"vistas": []}'')', m) into r;
    assert r #> '{quirofano,quitadas}' = '[]' and r #>> '{quirofano,separadas,0,cirugia_id}' = pg_temp.t('c-otra2')::text, r::text;
    assert (select c.estancia_id is null and c.estado = 'programada' and exists (select from public.programaciones_quirofano p
              where p.cirugia_id = c.id and p.liberada_en is null)
              and exists (select from public.solicitudes_material x where x.cirugia_id = c.id and x.estado = 'confirmado' and x.anulada_en is null)
              from public.cirugias c where c.id = pg_temp.t('c-otra2')), m;
    perform pg_temp.deshace('otra2');
    assert pg_temp.esta('otra2') = antes, m || ': ' || pg_temp.esta('otra2');
  end loop;
  -- Los dos casos en el mismo ingreso: la de Piso se cancela y la externa se separa; al deshacer, las dos vuelven.
  perform pg_temp.interna('dos', 'propia-a', 4);
  perform pg_temp.guardar('c-ext', pg_temp.externa_de('dos'));
  perform app.fn_ms_programar('cirugia', pg_temp.t('c-ext'), pg_temp.t('propia-a'), pg_temp.dia('ua') + 1, 'matutino', 1::smallint, false, 90,
                              null, null, null, true, true);
  perform pg_temp.ligar_a_mano('ext', 'dos');
  foreach m in array array['retira', 'anula'] loop
    assert jsonb_array_length(app.cirugias_para_retirar(pg_temp.t('e-dos')) -> 'cirugias') = 1;
    execute format('select pg_temp.%s(''dos'')', m) into r;
    assert jsonb_array_length(r #> '{quirofano,quitadas}') = 1 and pg_temp.esta('dos') = 'libre|cancelada|egresado', r::text;
    assert (select c.estancia_id is null and c.estado = 'programada' from public.cirugias c where c.id = pg_temp.t('c-ext')), m;
    perform pg_temp.deshace('dos');
    assert pg_temp.esta('dos') like 'Propia|+4|%|programada|en el censo'
       and (select c.estancia_id = pg_temp.t('e-dos') and c.estado = 'programada' from public.cirugias c where c.id = pg_temp.t('c-ext')), m;
  end loop;
  -- Un egreso de verdad sí cancela las dos.
  r := app.fn_egresar_censo(pg_temp.t('e-dos'), 'defuncion', p_pendientes => 'no_aplican', p_clave => gen_random_uuid());
  assert jsonb_array_length(r #> '{quirofano,quitadas}') = 2, r::text;

  -- Si después otra persona la canceló, al deshacer no se toca.
  perform pg_temp.retira('otra2', '{"vistas": []}');
  perform app.fn_suspender(pg_temp.t('c-otra2'), 'cancelada', (select clave from app.causas_oficiales() where clave = any (app.causas_de('cancelada')) limit 1));
  perform pg_temp.deshace('otra2');
  assert (select c.estancia_id is null and c.estado = 'cancelada' from public.cirugias c where c.id = pg_temp.t('c-otra2'));
end $$;

-- La externa ya operada: al anular se suelta y no se anuncia que conserve lugar; al deshacer vuelve.
do $$
declare r jsonb; c uuid;
begin
  perform pg_temp.interna('ope');
  perform pg_temp.guardar('c-ope', pg_temp.externa_de('ope'));
  c := pg_temp.t('c-ope');
  perform pg_temp.ligar_a_mano('ope', 'ope');
  perform pg_temp.operada('ope');
  r := pg_temp.anula('ope');
  assert r #> '{quirofano,separadas}' = '[]' and (select estancia_id is null and estado = 'realizada' from public.cirugias where id = c), r::text;
  perform pg_temp.deshace('ope');
  assert (select estancia_id = pg_temp.t('e-ope') and estado = 'realizada' from public.cirugias where id = c);
end $$;

-- ── 6. La que ya estaba suspendida deja de esperar fecha; al deshacer vuelve a esperar ───────────
do $$
declare s public.cirugia_suspensiones; d public.cirugia_suspensiones;
begin
  perform pg_temp.interna('sus', 'propia-a', 3);
  perform app.fn_suspender(pg_temp.t('c-sus'), 'suspendida', (select clave from app.causas_oficiales() where clave = any (app.causas_de('suspendida')) limit 1));
  select * into s from public.cirugia_suspensiones where cirugia_id = pg_temp.t('c-sus') and anulada_en is null;
  assert pg_temp.esta('sus') = 'libre|suspendida|en el censo' and app.cirugias_para_retirar(pg_temp.t('e-sus')) -> 'cirugias' = '[]';
  perform pg_temp.retira('sus');
  select * into d from public.cirugia_suspensiones where id = s.id;
  assert pg_temp.esta('sus') = 'libre|suspendida|egresado' and d.salida_estancia_id = pg_temp.t('e-sus')
     and (d.causa, d.tipo, d.registrada_en) is not distinct from (s.causa, s.tipo, s.registrada_en), d::text;
  perform pg_temp.deshace('sus');
  assert (select x.salida_estancia_id is null and x.resuelta_en is null from public.cirugia_suspensiones x where x.id = s.id);
end $$;

-- ── 7. Repetido y las de antes ───────────────────────────────────────────────────────────────────
do $$
declare r jsonb; v timestamptz; antes text; e public.estancias;
begin
  perform pg_temp.interna('rep', 'propia-a', 3);
  antes := pg_temp.esta('rep');
  r := pg_temp.retira('rep');
  v := (r ->> 'registro')::timestamptz;
  r := pg_temp.retira('rep', '{"vistas": []}');
  assert (r ->> 'repetida')::boolean and (r ->> 'registro')::timestamptz = v and r -> 'quirofano' = 'null', r::text;
  perform pg_temp.deshace('rep', v);
  r := pg_temp.deshace('rep', v);
  assert (r ->> 'repetido')::boolean and pg_temp.esta('rep') = antes, r::text;
  -- La versión anterior de la app, mientras se publica: también la quita y la regresa.
  e := app.fn_retirar_por_error(pg_temp.t('e-rep'), 'Duplicado');
  assert e.invalidada_tipo = 'error' and pg_temp.esta('rep') = 'libre|cancelada|egresado';
  e := app.fn_restituir_estancia(pg_temp.t('e-rep'));
  assert e.egreso_en is null and pg_temp.esta('rep') = antes, pg_temp.esta('rep');
  r := app.fn_anular_ingreso(pg_temp.t('e-rep'), 'Prueba');
  assert (r ->> 'anulada')::boolean and pg_temp.esta('rep') = 'libre|cancelada|egresado';
end $$;

-- ── 8. No cuenta como suspendida ─────────────────────────────────────────────────────────────────
do $$
begin
  assert (select c.veces_suspendida = 0 from public.cirugias c where c.id = pg_temp.t('c-rep'));
  assert (select count(*) from public.cirugia_suspensiones s where s.cirugia_id = pg_temp.t('c-rep') and s.tipo = 'cancelada' and s.anulada_en is null) = 1;
  assert not exists (select from public.cirugia_suspensiones s where s.egreso_estancia_id = pg_temp.t('e-rep') and s.tipo = 'suspendida');
end $$;

-- ── 10. La vecina no lee, no retira, no anula ni deshace lo de A ─────────────────────────────────
do $$
declare q text; antes text := pg_temp.esta('cam');
begin
  perform pg_temp.soy('carla');
  foreach q in array array[
    format('select app.cirugias_para_retirar(%L)', pg_temp.t('e-cam')),
    format('select app.fn_retirar_del_censo(%L, ''x'', ''{"vistas": []}'')', pg_temp.t('e-cam')),
    format('select app.fn_anular_ingreso(%L)', pg_temp.t('e-cam')),
    format('select app.fn_deshacer_registro_error(%L)', pg_temp.t('e-rep'))] loop
    assert pg_temp.no_la_ve(q), q;
  end loop;
  perform pg_temp.soy('ana');
  assert pg_temp.esta('cam') = antes and pg_temp.esta('rep') = 'libre|cancelada|egresado';
end $$;
rollback;
