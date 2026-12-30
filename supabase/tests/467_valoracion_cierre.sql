-- Pruebas de 0467–0470: cierre del flujo de valoraciones (entregas 5, 6 y 7).
--   · «No es candidato a cirugía»: solo la jefatura decide (se va sin operarse, pedir otra opinión,
--     se opera aceptando el riesgo: entra como urgencia, sin valoración ni laboratorios) y se deshace.
--   · «No se pudo»: pedirlo de otra forma, pedir la revaloración así o que decida el jefe.
--   · «Pedir revaloración» a un toque; «Ya está en condiciones de revalorar» desde Actualizar hoy;
--     «Todavía no está en condiciones» pregunta qué falta.
--   · Pedido compartido VPO/VPA; se operó de urgencia con la valoración abierta; recomendaciones de
--     quien pidió algo más y ya no vuelve; la valoración de la estancia anterior (reingreso).
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora (el plazo de 10 min se
-- prueba moviendo hacia atrás la hora de la decisión).
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate || ': ' || sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create temp table k (nombre text primary key, id uuid not null);
create or replace function pg_temp.k(n text) returns uuid language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$ insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id $$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de cadera',
    p_diagnostico_cie10 => 'S72.0', p_lado => 'derecho', p_cama => cama, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{hipertension}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.madre(estancia uuid, t text) returns uuid
language plpgsql as $$
declare v uuid;
begin
  select id into v from public.pendientes where estancia_id = estancia and tipo::text = t and estado = 'abierto';
  if v is null then
    v := (app.crear_pendiente_manual(estancia, t::public.tipo_pendiente, null, '{}'::jsonb)).id;
  end if;
  return v;
end $$;
create or replace function pg_temp.nodo(p uuid) returns jsonb
language sql as $$
  select n from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n where n ->> 'pendiente_id' = p::text
$$;
create or replace function pg_temp.fase(p uuid) returns text language sql as $$ select pg_temp.nodo(p) ->> 'fase' $$;
create or replace function pg_temp.hijo(madre uuid, t text) returns uuid
language sql as $$
  select x.id from public.valoracion_pedidos d join public.pendientes x on x.id = d.hijo_id
   where d.madre_id = madre and d.retirado_en is null and x.tipo::text = t and x.estado = 'abierto'
   order by x.creado_en, x.id limit 1
$$;
create or replace function pg_temp.abierta(estancia uuid, t text) returns uuid
language sql as $$ select id from public.pendientes where estancia_id = estancia and tipo::text = t and estado = 'abierto' $$;
-- Una madre «No es candidato a cirugía», esperando a la jefatura.
create or replace function pg_temp.no_candidato(nombre text, nss text, cama text) returns uuid
language plpgsql as $$
declare e uuid; m uuid;
begin
  e := pg_temp.guardar(nombre, pg_temp.ingresar(nombre, nss, cama));
  m := pg_temp.guardar(nombre || '_vpo', pg_temp.madre(e, 'vpo'));
  perform app.fn_pendiente_solicitar(m);
  perform app.fn_valoracion_no_apta(m, 'Riesgo cardiovascular prohibitivo', 'no_candidato');
  return m;
end $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000467a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000467a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000467b1', '00000000-0000-0000-0000-0000000467a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000467b2', '00000000-0000-0000-0000-0000000467a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000467b1', '00000000-0000-0000-0000-0000000467a1', 16, '{}'),
  ('00000000-0000-0000-0000-0000000467b2', '00000000-0000-0000-0000-0000000467a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000467a1'::uuid, '00000000-0000-0000-0000-0000000467b1'::uuid, (100 + n)::text, n
    from generate_series(1, 16) n
  union all
  select '00000000-0000-0000-0000-0000000467a2'::uuid, '00000000-0000-0000-0000-0000000467b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000467f1', false), ('00000000-0000-0000-0000-0000000467f2', false),
  ('00000000-0000-0000-0000-0000000467d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000467e1', '00000000-0000-0000-0000-0000000467a1',
   '00000000-0000-0000-0000-0000000467b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000467f1'),
  ('00000000-0000-0000-0000-0000000467e2', '00000000-0000-0000-0000-0000000467a2',
   '00000000-0000-0000-0000-0000000467b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000467f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000467c1', '00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000467c2', '00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', 'residente', 'Residente Prueba Dos');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000467c1', '00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000467c2', '00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000467b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000467d1', null, null)).id;
-- pedido 98: el laboratorio que pidió quien valora se cumple con su resultado y su día, no con «Hecho».
create or replace function pg_temp.cumplir_lab(p uuid) returns void language sql as $$
  select app.fn_capturar_bateria(x.estancia_id, now(), gen_random_uuid(),
           coalesce((select jsonb_object_agg(k, case k when 'hb' then 13 when 'plaquetas' then 250000 when 'glucosa' then 100
                                                     when 'tp' then 12 else 1 end)
                       from unnest(app.estudios_faltantes(x.datos)) k), '{}'),
           case when x.datos ? 'raro' then jsonb_build_array(jsonb_build_object(
             'nombre', x.datos ->> 'raro', 'valor', 'Normal', 'de', x.datos ->> 'raro')) else '[]' end, true, null, null, p)
    from public.pendientes x where x.id = p
$$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
declare t text := 'public.valoracion_decisiones'; f text;
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
  assert has_table_privilege('authenticated', t, 'SELECT'), t;
  assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
     and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT'), t;
  assert (select count(*) from information_schema.columns c
           where c.table_schema = 'public' and c.table_name = 'valoracion_decisiones'
             and c.column_name in ('unidad_id', 'servicio_id') and c.is_nullable = 'NO') = 2;
  foreach f in array array['app.fn_decidir_no_candidato(uuid, text, text, text, uuid, uuid)',
                           'app.fn_decidir_no_se_pudo(uuid, text, uuid, uuid)', 'app.fn_deshacer_decision(uuid)',
                           'app.fn_pedir_revaloracion(uuid, public.tipo_valoracion, text, uuid)',
                           'app.fn_deshacer_pedir_revaloracion(uuid)', 'app.fn_ya_en_condiciones(uuid, text, uuid, text, text, jsonb)',
                           'app.fn_deshacer_en_condiciones(uuid)', 'app.fn_todavia_no_en_condiciones(uuid, jsonb)',
                           'app.urgencia_de(uuid)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.hilo_linaje(uuid)', 'app.hilo_no_se_pudo(public.pendientes)',
                           'app.hilo_decision_json(public.pendientes)', 'app.no_apto_vigente(public.estancias)',
                           'app.hilo_tomar_madre(uuid, uuid)', 'app.valoracion_al_operarse()'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000467d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000467c1');

-- ── 1. «No es candidato»: nace la pregunta de la jefatura; el residente no decide ─
do $$
declare m uuid; n jsonb;
begin
  m := pg_temp.no_candidato('a', '4670000001', '101');
  n := pg_temp.nodo(m);
  assert n ->> 'fase' = 'jefatura' and n #>> '{pelota,pelota}' = 'jefatura', n;
  assert n #>> '{decision,sobre}' = 'no_candidato' and (n #>> '{decision,a_jefatura}')::boolean
     and n #>> '{decision,motivo}' = 'Riesgo cardiovascular prohibitivo' and n #>> '{decision,quien}' = 'Medicina interna', n;
  assert (select count(*) from public.valoracion_decisiones where madre_id = m and decision is null) = 1;
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'otra_opinion', null, 'Cardiología')$q$, m))
         like '42501:%jefatura%';
  -- La pregunta se ve también en la tabla (con su RLS).
  assert exists (select from public.valoracion_decisiones where madre_id = m);
  perform pg_temp.no_candidato('b', '4670000002', '102');
  perform pg_temp.no_candidato('c', '4670000003', '103');
end $$;

-- ── 2. El jefe decide: otra opinión, se va sin operarse, se opera con el riesgo ──
select pg_temp.como('00000000-0000-0000-0000-0000000467f1');
do $$
declare m uuid := pg_temp.k('a_vpo'); r jsonb; n jsonb; e public.estancias; s jsonb; v public.valoraciones;
begin
  -- Reglas.
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'quien_sabe')$q$, m)) like '22023:%Elige%';
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'otra_opinion', null, 'Neumología')$q$, m))
         like '22023:%Medicina interna o Cardiología%';
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'se_opera_con_riesgo', '  ')$q$, m))
         like '22023:%riesgo%';
  -- Pedir otra opinión: la valoración sigue viva con Cardiología.
  r := app.fn_decidir_no_candidato(m, 'otra_opinion', null, 'cardiologia', '00000000-0000-0000-0000-00000467aa01');
  assert r ->> 'fase' = 'pedir' and r ->> 'repetida' = 'false', r;
  assert (app.fn_decidir_no_candidato(m, 'otra_opinion', null, 'cardiologia', '00000000-0000-0000-0000-00000467aa01'))
         ->> 'repetida' = 'true';
  n := pg_temp.nodo(m);
  assert n ->> 'dueno' = 'Cardiología' and n ->> 'quien' = 'Cardiología' and n -> 'decision' = 'null'::jsonb
     and n #>> '{pelota,pelota}' = 'residente', n;
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'se_va_sin_operarse')$q$, m))
         like 'P0001:%ya no espera%';
  assert exists (select from jsonb_array_elements(app.hilos_de_valoracion() -> 'decisiones_recientes') x
                  where x ->> 'decision' = 'otra_opinion' and x ->> 'estancia_id' = pg_temp.k('a')::text);
  -- Cardiología lo da apto: se cierra como siempre.
  perform app.fn_pendiente_solicitar(m);
  v := app.fn_capturar_valoracion(pg_temp.k('a'), 'vpo', 'apto');
  assert v.valoro = 'Cardiología' and pg_temp.abierta(pg_temp.k('a'), 'vpo') is null, v::text;

  -- Se va sin operarse: el candado de siempre (manejo conservador).
  m := pg_temp.k('b_vpo');
  r := app.fn_decidir_no_candidato(m, 'se_va_sin_operarse', 'Se habló con la familia');
  perform pg_temp.guardar('b_decision', (r ->> 'decision_id')::uuid);
  select * into e from public.estancias where id = pg_temp.k('b');
  assert e.estado = 'en_evolucion' and not e.requiere_protocolo and e.estado_motivo like '%conservador%', e::text;
  assert (select cierre_nota like 'Se va sin operarse%' from public.pendientes where id = m);

  -- Se opera aceptando el riesgo: urgencia, sin valoración ni laboratorios; programar listo.
  m := pg_temp.k('c_vpo');
  r := app.fn_decidir_no_candidato(m, 'se_opera_con_riesgo', 'Fractura inestable; la familia acepta el riesgo');
  perform pg_temp.guardar('c_decision', (r ->> 'decision_id')::uuid);
  assert (select estado = 'cancelado' and cierre_decision = 'no_aplica'
                 and cierre_nota = 'No apta; se opera por decisión de jefatura: Fractura inestable; la familia acepta el riesgo'
            from public.pendientes where id = m);
  assert app.urgencia_de(pg_temp.k('c')) ->> 'nota' = 'Fractura inestable; la familia acepta el riesgo';
  s := (select app.censo_fila(x) from public.estancias x where x.id = pg_temp.k('c')) -> 'semaforo';
  assert s ->> 'color' = 'verde' and s -> 'motivos' = '[]'::jsonb and s #>> '{urgencia,nota}' is not null
     and jsonb_array_length(s #> '{urgencia,omitidos}') >= 1, s;
  assert (select estado from public.estancias where id = pg_temp.k('c')) = 'listo_para_programar';
end $$;

-- ── 3. Deshacer: 10 minutos, la pregunta vuelve a estar viva ────────────────────
do $$
declare r jsonb; m uuid;
begin
  r := app.fn_deshacer_decision(pg_temp.k('b_decision'));
  assert r ->> 'repetida' = 'false' and r ->> 'estado' = 'recien_ingresado', r;
  m := pg_temp.abierta(pg_temp.k('b'), 'vpo');
  assert m is not null and m <> pg_temp.k('b_vpo') and pg_temp.fase(m) = 'jefatura', pg_temp.nodo(m);
  assert (app.fn_deshacer_decision(pg_temp.k('b_decision'))) ->> 'repetida' = 'true';
  -- La urgencia también se deshace: la VPO vuelve abierta y sin urgencia.
  r := app.fn_deshacer_decision(pg_temp.k('c_decision'));
  m := pg_temp.abierta(pg_temp.k('c'), 'vpo');
  assert m is not null and pg_temp.fase(m) = 'jefatura' and app.urgencia_de(pg_temp.k('c')) is null, pg_temp.nodo(m);
  assert (select estado from public.estancias where id = pg_temp.k('c')) <> 'listo_para_programar';
  -- Y se vuelve a decidir (la vuelta es la misma: el linaje la encuentra).
  r := app.fn_decidir_no_candidato(m, 'se_opera_con_riesgo', 'Se decide en sesión del servicio');
  perform pg_temp.guardar('c_decision2', (r ->> 'decision_id')::uuid);
end $$;
reset role;
alter table public.valoracion_decisiones disable trigger user;
update public.valoracion_decisiones set decidida_en = decidida_en - interval '11 minutes' where id = pg_temp.k('c_decision2');
alter table public.valoracion_decisiones enable trigger user;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000467f1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_decision('%s')$q$, pg_temp.k('c_decision2'))) like 'P0001:%tiempo%';
  assert not exists (select from jsonb_array_elements(app.hilos_de_valoracion() -> 'decisiones_recientes') x
                      where x ->> 'decision_id' = pg_temp.k('c_decision2')::text);
end $$;

-- ── 4. «No se pudo»: el residente decide, o se lo pasa al jefe ───────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000467d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000467c1');
do $$
declare m uuid; eco uuid; r jsonb; n jsonb;
begin
  perform pg_temp.guardar('d', pg_temp.ingresar('NoSePudo', '4670000004', '104'));
  m := pg_temp.guardar('d_vpo', pg_temp.madre(pg_temp.k('d'), 'vpo'));
  perform app.fn_pendiente_solicitar(m);
  perform app.fn_valoracion_no_apta(m, 'Soplo', 'revalora', null,
            '[{"que":"estudio","estudio":"eco"},{"que":"laboratorios","texto":"Biometría hemática"}]');
  eco := pg_temp.hijo(m, 'estudio_gabinete');
  perform pg_temp.cumplir_lab(pg_temp.hijo(m, 'lab_especial'));
  -- No hay ecocardiograma en la unidad: «Ya no aplica».
  perform app.fn_decidir_pendiente(eco, 'no_aplica', 'No hay ecocardiograma en la unidad');
  n := pg_temp.nodo(m);
  assert n ->> 'fase' = 'no_se_pudo' and n #>> '{pelota,pelota}' = 'residente'
     and n #>> '{decision,sobre}' = 'no_se_pudo' and n #>> '{decision,hijo,descripcion}' = 'Ecocardiograma'
     and n #>> '{decision,hijo,nota}' = 'No hay ecocardiograma en la unidad', n;
  -- «Que decida el jefe»: la pelota es de la jefatura y el residente ya no la contesta.
  r := app.fn_decidir_no_se_pudo(m, 'jefe');
  assert pg_temp.nodo(m) #>> '{pelota,pelota}' = 'jefatura' and (pg_temp.nodo(m) #>> '{decision,a_jefatura}')::boolean;
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_se_pudo('%s', 'otra_forma')$q$, m)) like '42501:%jefe%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000467f1');
do $$
declare m uuid := pg_temp.k('d_vpo'); r jsonb; h public.pendientes;
begin
  -- Pedirlo de otra forma: nace «Otra unidad» con el mismo estudio y la valoración espera.
  r := app.fn_decidir_no_se_pudo(m, 'otra_forma');
  select * into h from public.pendientes where id = (r -> 'hijos' -> 0 ->> 'id')::uuid;
  assert h.tipo = 'otra_unidad' and h.descripcion = 'Ecocardiograma' and h.datos ->> 'para' = 'vpo', h::text;
  assert pg_temp.fase(m) = 'espera' and pg_temp.nodo(m) -> 'decision' = 'null'::jsonb;
  assert (select pedido_por from public.valoracion_pedidos where hijo_id = h.id) = 'Medicina interna';
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_se_pudo('%s', 'otra_forma')$q$, m)) like 'P0001:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000467d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000467c1');
do $$
declare m uuid := pg_temp.k('d_vpo'); r jsonb;
begin
  -- La otra unidad tampoco: pedir la revaloración así.
  perform app.fn_decidir_pendiente(pg_temp.hijo(m, 'otra_unidad'), 'no_aplica', 'No lo tienen');
  assert pg_temp.fase(m) = 'no_se_pudo';
  r := app.fn_decidir_no_se_pudo(m, 'revalorar_asi', '00000000-0000-0000-0000-00000467aa02');
  assert r ->> 'fase' = 'revalorar' and pg_temp.fase(m) = 'revalorar', r;
  assert (app.fn_decidir_no_se_pudo(m, 'revalorar_asi', '00000000-0000-0000-0000-00000467aa02')) ->> 'repetida' = 'true';
  -- «Todavía no está en condiciones»: ¿qué falta? Queda registrado y vuelve a «en espera».
  assert pg_temp.error_de(format($q$select app.fn_todavia_no_en_condiciones('%s', '[]')$q$, m)) like '22023:%falta%';
  r := app.fn_todavia_no_en_condiciones(m, '[{"que":"esperar"},{"que":"laboratorios","texto":"Glucosa central"}]');
  assert r ->> 'fase' = 'espera' and jsonb_array_length(r -> 'hijos') = 2, r;
  assert (select pedido_por from public.valoracion_pedidos where hijo_id = pg_temp.hijo(m, 'en_condiciones'))
         = 'Aún no en condiciones';
  assert pg_temp.nodo(m) #>> '{pelota,pelota}' = 'residente';
  perform app.fn_pendiente_solicitar(pg_temp.hijo(m, 'lab_especial'));
  assert pg_temp.nodo(m) #>> '{pelota,pelota}' = 'estudio', pg_temp.nodo(m);
  perform pg_temp.cumplir_lab(pg_temp.hijo(m, 'lab_especial'));
  assert pg_temp.nodo(m) #>> '{pelota,pelota}' = 'paciente', pg_temp.nodo(m);
end $$;

-- ── 5. «Ya está en condiciones de revalorar» desde Actualizar hoy ───────────────
do $$
declare m uuid := pg_temp.k('d_vpo'); r jsonb; r2 jsonb;
begin
  -- El paciente no apto (en evolución, lo deduce la app) también se actualiza cada día.
  r := app.fn_ya_en_condiciones(pg_temp.k('d'), null, '00000000-0000-0000-0000-00000467aa03');
  assert r ->> 'cerrados' = '1' and pg_temp.fase(m) = 'revalorar', r;
  perform pg_temp.guardar('d_act', (r ->> 'actualizacion_id')::uuid);
  assert (select valor = 'mejoro' and texto = 'Ya está en condiciones de revalorar'
            from public.pendiente_actualizaciones where id = pg_temp.k('d_act'));
  assert (app.fn_ya_en_condiciones(pg_temp.k('d'), null, '00000000-0000-0000-0000-00000467aa03')) ->> 'repetida' = 'true';
  assert pg_temp.error_de(format($q$select app.fn_ya_en_condiciones('%s')$q$, pg_temp.k('d'))) like 'P0001:%esperar%';
  -- Deshacer: vuelve a esperar al paciente.
  r2 := app.fn_deshacer_en_condiciones(pg_temp.k('d_act'));
  assert r2 ->> 'reabiertos' = '1' and pg_temp.fase(m) = 'espera' and pg_temp.hijo(m, 'en_condiciones') is not null, r2;
  -- Con el motivo corregido (1431): se guarda junto y se deshace junto. Se regresa al final, para no mover lo que sigue.
  begin
    perform app.fn_cambiar_estado(pg_temp.k('d'), 'en_evolucion', 'Por petición del médico de base: para vigilar');
    assert pg_temp.error_de(format($q$select app.fn_ya_en_condiciones('%s', p_motivo => 'x', p_motivo_visto => 'lo de antes')$q$,
                                   pg_temp.k('d'))) like 'PT409:%para vigilar%';
    assert pg_temp.fase(m) = 'espera', 'no se guardó a medias';
    r := app.fn_ya_en_condiciones(pg_temp.k('d'), p_motivo => 'ya compensado',
                                  p_motivo_visto => 'Por petición del médico de base: para vigilar');
    assert r ->> 'cerrados' = '1' and pg_temp.fase(m) = 'revalorar', r;
    assert (select estado_motivo = 'Por petición del médico de base: ya compensado' from public.estancias where id = pg_temp.k('d'));
    r2 := app.fn_deshacer_en_condiciones((r ->> 'actualizacion_id')::uuid);
    assert r2 ->> 'reabiertos' = '1' and pg_temp.fase(m) = 'espera', r2;
    assert (select estado_motivo = 'Por petición del médico de base: para vigilar' from public.estancias where id = pg_temp.k('d'));
    raise exception 'regresa' using errcode = 'ZZ999';
  exception when sqlstate 'ZZ999' then null;
  end;
end $$;

-- ── 6. «Pedir revaloración» a un toque (aviso de los 30 días) ───────────────────
do $$
declare e uuid; r jsonb; m uuid;
begin
  e := pg_temp.guardar('f', pg_temp.ingresar('Treinta', '4670000006', '106'));
  assert pg_temp.error_de(format($q$select app.fn_pedir_revaloracion('%s', 'vpa')$q$, e)) like 'P0001:%';
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto');
  assert pg_temp.abierta(e, 'vpo') is null;
  r := app.fn_pedir_revaloracion(e, 'vpo', 'Cumplió 30 días', '00000000-0000-0000-0000-00000467aa04');
  m := (r ->> 'pendiente_id')::uuid;
  assert r ->> 'fase' = 'revalorar' and pg_temp.fase(m) = 'revalorar', r;
  assert pg_temp.nodo(m) #>> '{revaloracion,motivo}' = 'Cumplió 30 días'
     and pg_temp.nodo(m) #>> '{revaloracion,resultado_previo}' = 'apto'
     and pg_temp.nodo(m) -> 'revaloracion' -> 'clave' is null, pg_temp.nodo(m);
  assert (app.fn_pedir_revaloracion(e, 'vpo', 'x', '00000000-0000-0000-0000-00000467aa04')) ->> 'repetida' = 'true';
  assert pg_temp.error_de(format($q$select app.fn_pedir_revaloracion('%s', 'vpo')$q$, e)) like 'P0001:%abierta%';
  -- La valoración no caduca ni bloquea: la vigente sigue siendo apta.
  assert (select app.censo_fila(x) from public.estancias x where x.id = e) #>> '{valoraciones,vpo,resultado}' = 'apto';
  r := app.fn_deshacer_pedir_revaloracion(m);
  assert r ->> 'repetida' = 'false' and pg_temp.abierta(e, 'vpo') is null, r;
end $$;

-- ── 7. Pedido compartido VPO/VPA ───────────────────────────────────────────────
do $$
declare e uuid; mo uuid; ma uuid; lab uuid; n jsonb; r jsonb;
begin
  e := pg_temp.guardar('g', pg_temp.ingresar('Compartido', '4670000007', '107'));
  mo := pg_temp.madre(e, 'vpo');
  ma := pg_temp.madre(e, 'vpa');
  perform app.fn_pendiente_solicitar(mo);
  perform app.fn_valoracion_no_apta(mo, 'Anemia', 'revalora', null, '[{"que":"laboratorios","texto":"Biometría hemática"}]');
  lab := pg_temp.hijo(mo, 'lab_especial');
  n := pg_temp.nodo(ma);
  assert n -> 'compartibles' @> jsonb_build_array(jsonb_build_object('pendiente_id', lab, 'de', 'vpo')), n;
  perform app.fn_pendiente_solicitar(ma);
  r := app.fn_valoracion_no_apta(ma, 'Anemia', 'revalora', null,
         jsonb_build_array(jsonb_build_object('que', 'existente', 'pendiente', lab)));
  assert r -> 'hijos' -> 0 ->> 'id' = lab::text and (r -> 'hijos' -> 0 ->> 'compartido')::boolean, r;
  assert (select count(*) from public.valoracion_pedidos where hijo_id = lab and retirado_en is null) = 2;
  assert (select count(*) from public.pendientes where estancia_id = e and tipo = 'lab_especial' and estado = 'abierto') = 1;
  assert pg_temp.nodo(ma) -> 'compartibles' = '[]'::jsonb;
  assert pg_temp.error_de(format($q$select app.fn_agregar_pedido('%s', '[{"que":"existente","pendiente":"%s"}]')$q$, ma, mo))
         like 'P0001:%';
  -- Al cumplirse, las dos regresan a «Solicitar revaloración».
  perform pg_temp.cumplir_lab(lab);
  assert pg_temp.fase(mo) = 'revalorar' and pg_temp.fase(ma) = 'revalorar';
end $$;

-- ── 8. Se operó de urgencia con la valoración abierta ───────────────────────────
reset role;
do $$
declare e uuid := pg_temp.k('d'); m uuid := pg_temp.k('d_vpo');
begin
  insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, datos, creado_por)
  values ('00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', e, 'otro', 'Sigue suelto',
          'manual', '{}', '00000000-0000-0000-0000-0000000467c1');
  perform pg_temp.guardar('d_otro', (select x.id from public.pendientes x where x.estancia_id = e and x.descripcion = 'Sigue suelto'));
  insert into public.valoracion_pedidos (unidad_id, servicio_id, estancia_id, tipo, madre_id, padre_id, hijo_id, pedido_por,
                                         creado_por)
  values ('00000000-0000-0000-0000-0000000467a1', '00000000-0000-0000-0000-0000000467b1', e, 'vpo', m, m,
          pg_temp.k('d_otro'), 'Medicina interna', '00000000-0000-0000-0000-0000000467c1');
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10)
  select x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'urgencia', '00000000-0000-0000-0000-0000000467c1', 'programada', 'S72.0'
    from public.estancias x where x.id = e;
  update public.cirugias set estado = 'realizada' where estancia_id = e;
  assert (select estado = 'cancelado' and cierre_nota = 'Se operó de urgencia sin valoración'
                 and datos ->> 'sin_valoracion' = 'urgencia' from public.pendientes where id = m);
  -- «Revisar si ya está en condiciones» ya no aplica; lo demás sigue como pendiente normal.
  assert not exists (select from public.pendientes where estancia_id = e and tipo = 'en_condiciones' and estado = 'abierto');
  assert (select estado from public.pendientes where id = pg_temp.k('d_otro')) = 'abierto';
end $$;

-- ── 9. Recomendaciones de quien pidió algo más y ya no vuelve ───────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000467d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000467c1');
do $$
declare e uuid; m uuid; i uuid; rec jsonb;
begin
  e := pg_temp.guardar('h', pg_temp.ingresar('Neumo', '4670000008', '108'));
  m := pg_temp.madre(e, 'vpo');
  perform app.fn_pendiente_solicitar(m);
  perform app.fn_valoracion_no_apta(m, 'EPOC', 'pasa_a_otro_servicio', 'Neumología');
  i := pg_temp.hijo(m, 'interconsulta');
  perform app.fn_pendiente_solicitar(i);
  perform app.fn_contestar_interconsulta(i, 'pidio_y_no_vuelve', 'Nebulizar antes de cirugía',
                                         '[{"que":"laboratorios","texto":"Gasometría"}]');
  select x into rec from jsonb_array_elements(app.hilos_de_valoracion() -> 'recomendaciones') x
   where x ->> 'estancia_id' = e::text;
  assert rec ->> 'texto' = 'Nebulizar antes de cirugía' and rec ->> 'respuesta' = 'pidio_y_no_vuelve', rec;
end $$;

-- ── 10. Reingreso: la valoración de la estancia anterior, como referencia ───────
do $$
declare e uuid; e2 uuid; a jsonb;
begin
  e := pg_temp.ingresar('Reingreso', '4670000010', '110');
  perform app.fn_capturar_valoracion(e, 'vpo', 'apto_con_recomendaciones', p_nota => 'Control de presión');
  perform app.fn_egresar_censo(e, 'alta', 'propios_medios', p_pendientes => 'no_aplican',
                               p_egreso_en => now() - interval '2 hours');
  e2 := (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente Reingreso',
          p_via_ingreso => 'urgencias', p_nss => '4670000010', p_agregado => '1M1960OR',
          p_diagnostico_texto => 'Fractura de cadera', p_diagnostico_cie10 => 'S72.0', p_lado => 'izquierdo',
          p_cama => '111', p_ingreso_en => now(), p_comorbilidades => '{hipertension}',
          p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid;
  assert e2 <> e;
  perform pg_temp.madre(e2, 'vpo');
  select x into a from jsonb_array_elements(app.hilos_de_valoracion() -> 'anteriores') x
   where x ->> 'estancia_id' = e2::text and x ->> 'tipo' = 'vpo';
  assert a ->> 'estancia_anterior_id' = e::text and a #>> '{valoracion,resultado}' = 'apto_con_recomendaciones'
     and a #>> '{valoracion,nota}' = 'Control de presión', app.hilos_de_valoracion() -> 'anteriores';
end $$;

-- ── 11. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000467f2');
do $$
declare b uuid; m uuid; r jsonb;
begin
  assert app.hilos_de_valoracion() -> 'nodos' = '[]'::jsonb
     and app.hilos_de_valoracion() -> 'decisiones_recientes' = '[]'::jsonb
     and app.hilos_de_valoracion() -> 'anteriores' = '[]'::jsonb
     and app.hilos_de_valoracion() -> 'recomendaciones' = '[]'::jsonb, app.hilos_de_valoracion();
  assert not exists (select from public.valoracion_decisiones);
  assert app.urgencia_de(pg_temp.k('c')) is null;
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_candidato('%s', 'se_va_sin_operarse')$q$,
                                 pg_temp.k('b_vpo'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_decision('%s')$q$, pg_temp.k('c_decision2'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_decidir_no_se_pudo('%s', 'jefe')$q$, pg_temp.k('d_vpo'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_revaloracion('%s', 'vpo')$q$, pg_temp.k('f'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_ya_en_condiciones('%s')$q$, pg_temp.k('d'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_en_condiciones('%s')$q$, pg_temp.k('d_act'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_todavia_no_en_condiciones('%s', '[{"que":"esperar"}]')$q$,
                                 pg_temp.k('d_vpo'))) like 'P0002:%';
  -- Su propio «No es candidato», con la misma clave de idempotencia que usó A: es por servicio.
  b := pg_temp.ingresar('Vecina', '4670000009', '201');
  m := pg_temp.madre(b, 'vpo');
  perform app.fn_pendiente_solicitar(m);
  perform app.fn_valoracion_no_apta(m, 'Riesgo alto', 'no_candidato');
  r := app.fn_decidir_no_candidato(m, 'otra_opinion', null, 'Cardiología', '00000000-0000-0000-0000-00000467aa01');
  assert r ->> 'repetida' = 'false' and r ->> 'fase' = 'pedir', r;
  assert (select count(*) from public.valoracion_decisiones) = 1;
end $$;

rollback;
