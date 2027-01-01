-- Pruebas de 0460–0466: la valoración que no se suelta (entregas 3 y 4).
--   · «No apto» ya no cierra la VPO/VPA: la madre sigue viva y dice dónde está (fase y pelota).
--   · Lo que pidió nace con su formato, colgado de ella; con todo cumplido vuelve sola a
--     «Solicitar revaloración».
--   · Cardiología se queda con la VPO; cualquier otro servicio deja sus recomendaciones y la
--     valoración regresa a su dueño. La VPA siempre la revalora Anestesiología.
--   · «¿Qué contestó?» con nietos; «Deshacer» de una respuesta; «No es candidato».
--   · Varios pendientes abiertos del mismo tipo con texto distinto.
--   · 0466: «Sin tiempo quirúrgico» ya no es motivo; «Se operan hoy» trae a todos.
-- Dos unidades: la vecina no ve ni toca nada. Sin depender de la hora (el plazo de 10 min se
-- prueba moviendo hacia atrás la hora de captura).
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
-- La madre (VPO/VPA abierta) de una estancia; la crea a mano si la regla no la abrió.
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
create or replace function pg_temp.nodo(estancia uuid, p uuid) returns jsonb
language sql as $$
  select n from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n
   where n ->> 'estancia_id' = estancia::text and n ->> 'pendiente_id' = p::text
$$;
create or replace function pg_temp.fase(p uuid) returns text
language sql as $$ select n ->> 'fase' from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n
                    where n ->> 'pendiente_id' = p::text $$;
create or replace function pg_temp.hijo(madre uuid, t text) returns uuid
language sql as $$
  select x.id from public.valoracion_pedidos d join public.pendientes x on x.id = d.hijo_id
   where d.madre_id = madre and d.retirado_en is null and x.tipo::text = t and x.estado = 'abierto'
   order by x.creado_en, x.id limit 1
$$;
create or replace function pg_temp.abiertos(estancia uuid, t text) returns integer
language sql as $$ select count(*)::integer from public.pendientes where estancia_id = estancia and tipo::text = t
                                                                     and estado = 'abierto' $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000460a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000460a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000460b1', '00000000-0000-0000-0000-0000000460a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000460b2', '00000000-0000-0000-0000-0000000460a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000460b1', '00000000-0000-0000-0000-0000000460a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000460b2', '00000000-0000-0000-0000-0000000460a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000460a1'::uuid, '00000000-0000-0000-0000-0000000460b1'::uuid, (100 + n)::text, n
    from generate_series(1, 8) n
  union all
  select '00000000-0000-0000-0000-0000000460a2'::uuid, '00000000-0000-0000-0000-0000000460b2'::uuid, (200 + n)::text, n
    from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000460f1', false), ('00000000-0000-0000-0000-0000000460f2', false),
  ('00000000-0000-0000-0000-0000000460d1', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000460e1', '00000000-0000-0000-0000-0000000460a1',
   '00000000-0000-0000-0000-0000000460b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000460f1'),
  ('00000000-0000-0000-0000-0000000460e2', '00000000-0000-0000-0000-0000000460a2',
   '00000000-0000-0000-0000-0000000460b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000460f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000460c1', '00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1', 'residente', 'Residente Prueba Uno'),
  ('00000000-0000-0000-0000-0000000460c2', '00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1', 'residente', 'Residente Prueba Dos'),
  ('00000000-0000-0000-0000-0000000460c3', '00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1', 'medico_base', 'Base Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000460c1', '00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000460c2', '00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000460b1') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000460d1', null, null)).id;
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
declare t text; f text;
begin
  foreach t in array array['public.valoracion_vueltas', 'public.valoracion_pedidos', 'public.valoracion_pelotas'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert not has_table_privilege('authenticated', t, 'INSERT') and not has_table_privilege('authenticated', t, 'UPDATE')
       and not has_table_privilege('authenticated', t, 'DELETE') and not has_table_privilege('anon', t, 'SELECT'), t;
    -- Las tres llevan unidad y servicio.
    assert (select count(*) from information_schema.columns c
             where c.table_schema || '.' || c.table_name = t and c.column_name in ('unidad_id', 'servicio_id')
               and c.is_nullable = 'NO') = 2, t;
  end loop;
  foreach f in array array['app.fn_valoracion_no_apta(uuid, text, text, text, jsonb, uuid, jsonb)',
                           'app.fn_contestar_interconsulta(uuid, text, text, jsonb, uuid)',
                           'app.fn_agregar_pedido(uuid, jsonb, jsonb)', 'app.fn_deshacer_vuelta(uuid)',
                           'app.hilos_de_valoracion(uuid[])'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'), f;
  end loop;
  foreach f in array array['app.hilo_fase(public.pendientes)', 'app.hilo_dueno(uuid, public.tipo_valoracion)',
                           'app.hilo_anotar_pelota(uuid)', 'app.hilo_contestar_solicitud(uuid)', 'app.hilo_ultima(uuid)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
  end loop;
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000460d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c1');

-- ── 1. Interna pidió corregir la glucosa: la madre sigue viva y vuelve sola ─────
do $$
declare m uuid; r jsonb; n jsonb; v public.valoraciones; h uuid; i uuid;
begin
  perform pg_temp.guardar('a', pg_temp.ingresar('Glucosa', '4600000001', '101'));
  m := pg_temp.guardar('a_vpo', pg_temp.madre(pg_temp.k('a'), 'vpo'));
  assert pg_temp.fase(m) = 'pedir', app.hilos_de_valoracion();
  assert pg_temp.nodo(pg_temp.k('a'), m) ->> 'dueno' = 'Medicina interna';
  perform app.fn_pendiente_solicitar(m);
  assert pg_temp.fase(m) = 'revisar';
  assert pg_temp.nodo(pg_temp.k('a'), m) #>> '{pelota,pelota}' = 'interconsultante';
  -- Reglas del embudo.
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', ' ', 'revalora', null, '[{"que":"otro","texto":"x"}]')$q$, m))
         like '22023:%por qué%';
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'Glucosa alta', 'revalora')$q$, m))
         like '22023:%Marca lo que pidió%';
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'Glucosa alta', 'revalora', null, '[{"que":"laboratorios"}]')$q$, m))
         like '22023:%laboratorios%';
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'Glucosa alta', 'después')$q$, m))
         like '22023:%qué sigue%';
  r := app.fn_valoracion_no_apta(m, 'Glucosa de 280 mg/dL', 'revalora', null,
         '[{"que":"laboratorios","texto":"Glucosa central en ayuno"},{"que":"indicaciones","texto":"Esquema de insulina"}]',
         '00000000-0000-0000-0000-00000046aa01');
  assert r ->> 'fase' = 'espera' and jsonb_array_length(r -> 'hijos') = 2, r;
  assert (app.fn_valoracion_no_apta(m, 'otra', 'revalora', null, '[{"que":"otro","texto":"x"}]',
                                    '00000000-0000-0000-0000-00000046aa01')) ->> 'repetida' = 'true';
  perform pg_temp.guardar('a_vuelta', (r ->> 'vuelta_id')::uuid);
  -- La madre sigue abierta; la valoración «No apto» quedó con quién valoró; la solicitud, contestada.
  assert pg_temp.abiertos(pg_temp.k('a'), 'vpo') = 1;
  select * into v from public.valoraciones where id = (r ->> 'valoracion_id')::uuid;
  assert v.resultado = 'no_apto' and v.valoro = 'Medicina interna' and v.nota = 'Glucosa de 280 mg/dL', v::text;
  assert (select contestada_en is not null from public.pendiente_solicitudes where pendiente_id = m and deshecha_en is null);
  -- Los hijos nacen colgados, para la VPO; el laboratorio especial se pide con formato.
  h := pg_temp.hijo(m, 'lab_especial');
  assert (select descripcion = 'Glucosa central en ayuno' and datos ->> 'para' = 'vpo' from public.pendientes where id = h);
  assert (select descripcion from public.pendientes where id = pg_temp.hijo(m, 'otro')) = 'Actualizar indicaciones: Esquema de insulina';
  n := pg_temp.nodo(pg_temp.k('a'), m);
  assert n ->> 'fase' = 'espera' and jsonb_array_length(n -> 'espera') = 2 and n #>> '{pelota,pelota}' = 'residente'
     and n #>> '{ultima,respuesta}' = 'no_apto' and jsonb_array_length(n -> 'vueltas') = 1, n;
  -- La fila: la valoración vigente es «No apto» (el paciente queda en evolución).
  assert (select app.censo_fila(e) from public.estancias e where e.id = pg_temp.k('a')) #>> '{valoraciones,vpo,resultado}' = 'no_apto';
  assert (select app.censo_fila(e) from public.estancias e where e.id = pg_temp.k('a')) #>> '{valoraciones,vpo,valoro}' = 'Medicina interna';
  -- Se pide el laboratorio: la pelota es del estudio.
  perform app.fn_pendiente_solicitar(h);
  i := pg_temp.hijo(m, 'otro');
  perform app.fn_resolver_pendiente(i, 'Hecho');
  -- 0691 (m1): el «otro» que pidió la valoración lo dice en su resultado (cerrado sin nada dice
  -- solo «Hecho»).
  assert (select app.resultado_de_pendiente(x) ->> 'de_valoracion' from public.pendientes x where x.id = i) = 'true',
    'de_valoracion del otro';
  assert pg_temp.nodo(pg_temp.k('a'), m) #>> '{pelota,pelota}' = 'estudio', pg_temp.nodo(pg_temp.k('a'), m);
  -- «Todavía no está en condiciones» (discreto): se agrega a lo que se espera.
  r := app.fn_agregar_pedido(m, '[{"que":"esperar"}]');
  assert r ->> 'fase' = 'espera' and r -> 'hijos' -> 0 ->> 'tipo' = 'en_condiciones', r;
  perform app.fn_resolver_pendiente(pg_temp.hijo(m, 'en_condiciones'), 'Hecho');
  perform pg_temp.cumplir_lab(h);
  -- Con todo cumplido vuelve sola a «Solicitar revaloración».
  assert pg_temp.fase(m) = 'revalorar' and pg_temp.nodo(pg_temp.k('a'), m) #>> '{pelota,pelota}' = 'residente';
  perform app.fn_pendiente_solicitar(m);
  assert pg_temp.fase(m) = 'revisar';
  v := app.fn_capturar_valoracion(pg_temp.k('a'), 'vpo', 'apto');
  assert v.valoro = 'Medicina interna' and pg_temp.abiertos(pg_temp.k('a'), 'vpo') = 0;
  -- Los tramos de la pelota quedaron cerrados.
  assert not exists (select from public.valoracion_pelotas where madre_id = m and hasta is null);
  assert (select count(*) from public.valoracion_pelotas where madre_id = m) >= 4;
end $$;

-- ── 2. Interna pide Cardiología: la VPO pasa al cardiólogo y ya no regresa ──────
do $$
declare m uuid; r jsonb; v public.valoraciones; eco uuid;
begin
  perform pg_temp.guardar('b', pg_temp.ingresar('Cardio', '4600000002', '102'));
  m := pg_temp.guardar('b_vpo', pg_temp.madre(pg_temp.k('b'), 'vpo'));
  perform app.fn_pendiente_solicitar(m);
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'Soplo', 'pasa_a_otro_servicio')$q$, m))
         like '22023:%servicio%';
  r := app.fn_valoracion_no_apta(m, 'Soplo sistólico, FEVI desconocida', 'pasa_a_otro_servicio', 'Cardiología');
  assert r ->> 'dueno' = 'Cardiología' and r ->> 'fase' = 'pedir' and r -> 'hijos' = '[]'::jsonb, r;
  assert (select valoro from public.valoraciones where id = (r ->> 'valoracion_id')::uuid) = 'Medicina interna';
  assert pg_temp.nodo(pg_temp.k('b'), m) ->> 'quien' = 'Cardiología';
  perform app.fn_pendiente_solicitar(m);
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'x', 'pasa_a_otro_servicio', 'cardiologia')$q$, m))
         like '22023:%ya es de Cardiología%';
  r := app.fn_valoracion_no_apta(m, 'Descartar valvulopatía', 'revalora', null,
         '[{"que":"estudio","estudio":"eco"},{"que":"laboratorios","texto":"Enzimas cardiacas"}]');
  assert r ->> 'dueno' = 'Cardiología' and r ->> 'fase' = 'espera', r;
  eco := pg_temp.hijo(m, 'estudio_gabinete');
  assert (select descripcion = 'Ecocardiograma' and datos ->> 'formato' = 'servicios' and datos ->> 'servicio' = 'Electrodiagnóstico'
            from public.pendientes where id = eco);
  -- Estudio especial: el usuario elige 4-30-8; formato que no existe, error.
  assert pg_temp.error_de(format($q$select app.fn_agregar_pedido('%s', '[{"que":"estudio","estudio":"especial","texto":"Gammagrama","formato":"receta"}]')$q$, m))
         like '22023:%formato%';
  r := app.fn_agregar_pedido(m, '[{"que":"estudio","estudio":"especial","texto":"Gammagrama cardiaco","formato":"referencia"}]');
  assert (select datos ->> 'formato' from public.pendientes where id = (r -> 'hijos' -> 0 ->> 'id')::uuid) = 'referencia';
  -- Cumplido, la revaloración la da Cardiología.
  perform app.fn_resolver_pendiente(eco, 'Hecho');
  perform pg_temp.cumplir_lab(pg_temp.hijo(m, 'lab_especial'));
  perform app.fn_resolver_pendiente((r -> 'hijos' -> 0 ->> 'id')::uuid, 'Hecho');
  assert pg_temp.fase(m) = 'revalorar', pg_temp.nodo(pg_temp.k('b'), m);
  perform app.fn_pendiente_solicitar(m);
  v := app.fn_capturar_valoracion(pg_temp.k('b'), 'vpo', 'apto_con_recomendaciones', p_nota => 'Continuar betabloqueador');
  assert v.valoro = 'Cardiología' and pg_temp.abiertos(pg_temp.k('b'), 'vpo') = 0, v::text;
end $$;

-- ── 3. VPA no apta por infección: siempre la revalora Anestesiología ─────────────
do $$
declare m uuid; r jsonb; v public.valoraciones;
begin
  perform pg_temp.guardar('c', pg_temp.ingresar('Vía aérea', '4600000003', '103'));
  m := pg_temp.guardar('c_vpa', pg_temp.madre(pg_temp.k('c'), 'vpa'));
  perform app.fn_pendiente_solicitar(m);
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'Infección', 'pasa_a_otro_servicio', 'Neumología')$q$, m))
         like '22023:%Anestesiología%';
  r := app.fn_valoracion_no_apta(m, 'Infección de vías aéreas', 'revalora', null,
         '[{"que":"esperar"},{"que":"indicaciones","texto":"Antibiótico 7 días"}]');
  assert r ->> 'dueno' = 'Anestesiología' and r ->> 'fase' = 'espera', r;
  perform app.fn_resolver_pendiente(pg_temp.hijo(m, 'otro'), 'Hecho');
  assert pg_temp.nodo(pg_temp.k('c'), m) #>> '{pelota,pelota}' = 'paciente', pg_temp.nodo(pg_temp.k('c'), m);
  assert (select valoro from public.valoraciones where id = (r ->> 'valoracion_id')::uuid) = 'Anestesiología';
  -- La revaloran apto: «Revisar si ya está en condiciones» se cierra con ella.
  v := app.fn_capturar_valoracion(pg_temp.k('c'), 'vpa', 'apto');
  assert pg_temp.abiertos(pg_temp.k('c'), 'vpa') = 0 and pg_temp.abiertos(pg_temp.k('c'), 'en_condiciones') = 0;
end $$;

-- ── 4. Otro servicio: pide sus cosas, deja recomendaciones y la VPO regresa a interna ─
do $$
declare m uuid; i uuid; r jsonb; g uuid; rec jsonb;
begin
  perform pg_temp.guardar('d', pg_temp.ingresar('Neumo', '4600000004', '104'));
  m := pg_temp.guardar('d_vpo', pg_temp.madre(pg_temp.k('d'), 'vpo'));
  perform app.fn_pendiente_solicitar(m);
  r := app.fn_valoracion_no_apta(m, 'EPOC descompensado', 'pasa_a_otro_servicio', 'Neumología');
  -- No pasa a Neumología: nace la interconsulta y la VPO sigue siendo de interna.
  assert r ->> 'dueno' = 'Medicina interna' and r ->> 'fase' = 'espera', r;
  assert (select siguiente from public.valoracion_vueltas where id = (r ->> 'vuelta_id')::uuid) = 'revalora';
  i := pg_temp.guardar('d_ic', pg_temp.hijo(m, 'interconsulta'));
  assert (select descripcion = 'Neumología' and (datos ->> 'valora')::boolean from public.pendientes where id = i);
  assert pg_temp.fase(i) = 'pedir';
  assert pg_temp.error_de(format($q$select app.fn_contestar_interconsulta('%s', 'sin_pendientes')$q$, i)) like '22023:%Escribe%';
  perform app.fn_pendiente_solicitar(i);
  assert pg_temp.fase(i) = 'revisar' and pg_temp.nodo(pg_temp.k('d'), m) #>> '{pelota,quien}' = 'Neumología';
  -- Neumología pidió una gasometría (nieto) y vuelve a valorar.
  r := app.fn_contestar_interconsulta(i, 'pidio_y_vuelve', null, '[{"que":"laboratorios","texto":"Gasometría arterial"}]');
  g := (r -> 'hijos' -> 0 ->> 'id')::uuid;
  assert pg_temp.fase(i) = 'espera' and pg_temp.fase(m) = 'espera';
  assert (pg_temp.nodo(pg_temp.k('d'), g) ->> 'nivel')::int = 2 and pg_temp.nodo(pg_temp.k('d'), g) ->> 'pedido_por' = 'Neumología';
  perform pg_temp.cumplir_lab(g);
  assert pg_temp.fase(i) = 'revalorar' and pg_temp.fase(m) = 'espera';
  perform app.fn_pendiente_solicitar(i);
  r := app.fn_contestar_interconsulta(i, 'sin_pendientes', 'Nebulizaciones con salbutamol cada 8 h');
  assert pg_temp.abiertos(pg_temp.k('d'), 'interconsulta') = 0;
  -- Regresa a interna: «Solicitar revaloración a Medicina interna».
  assert pg_temp.fase(m) = 'revalorar' and pg_temp.nodo(pg_temp.k('d'), m) ->> 'quien' = 'Medicina interna';
  select x into rec from jsonb_array_elements(app.hilos_de_valoracion() -> 'recomendaciones') x
   where x ->> 'estancia_id' = pg_temp.k('d')::text;
  assert rec ->> 'quien' = 'Neumología' and rec ->> 'texto' = 'Nebulizaciones con salbutamol cada 8 h', rec;
  -- Varias interconsultas abiertas a la vez, de servicios distintos; la misma dos veces, no.
  perform app.fn_agregar_pedido(m, '[{"que":"interconsulta","texto":"Nefrología"},{"que":"interconsulta","texto":"Geriatría"}]');
  assert pg_temp.abiertos(pg_temp.k('d'), 'interconsulta') = 2;
  r := app.fn_agregar_pedido(m, '[{"que":"interconsulta","texto":"nefrología "}]');
  assert pg_temp.abiertos(pg_temp.k('d'), 'interconsulta') = 2 and r -> 'hijos' -> 0 ->> 'nuevo' = 'false', r;
end $$;

-- ── 5. Deshacer una respuesta: 10 min, quien la capturó o el jefe ───────────────
do $$
declare m uuid; r jsonb; u uuid; lab uuid; x jsonb;
begin
  perform pg_temp.guardar('e', pg_temp.ingresar('Deshacer', '4600000005', '105'));
  m := pg_temp.guardar('e_vpo', pg_temp.madre(pg_temp.k('e'), 'vpo'));
  perform app.fn_pendiente_solicitar(m);
  r := app.fn_valoracion_no_apta(m, 'Potasio bajo', 'revalora', null,
         '[{"que":"laboratorios","texto":"Electrolitos séricos"},{"que":"otro","texto":"Reponer potasio"}]');
  u := pg_temp.guardar('e_vuelta', (r ->> 'vuelta_id')::uuid);
  lab := pg_temp.hijo(m, 'lab_especial');
  perform app.fn_pendiente_solicitar(lab);
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c2');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_vuelta('%s')$q$, pg_temp.k('e_vuelta'))) like '42501:%';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c1');
do $$
declare r jsonb; m uuid := pg_temp.k('e_vpo');
begin
  r := app.fn_deshacer_vuelta(pg_temp.k('e_vuelta'));
  -- Lo que seguía por pedir se cancela; lo ya pedido queda (y lo dice).
  assert r -> 'cancelados' = '["Reponer potasio"]'::jsonb and r -> 'quedan' = '["Electrolitos séricos"]'::jsonb, r;
  assert (app.fn_deshacer_vuelta(pg_temp.k('e_vuelta'))) ->> 'repetida' = 'true';
  -- La madre vuelve a «Revisar si ya valoró»; la valoración «No apto», anulada.
  assert pg_temp.fase(m) = 'revisar', pg_temp.nodo(pg_temp.k('e'), m);
  assert (select app.censo_fila(e) from public.estancias e where e.id = pg_temp.k('e')) #>> '{valoraciones,vpo}' is null;
  assert not exists (select from public.valoracion_pedidos where madre_id = m and retirado_en is null);
  -- Otra vez no apto, y a los 11 minutos ya no se deshace.
  r := app.fn_valoracion_no_apta(m, 'Potasio bajo', 'revalora', null, '[{"que":"otro","texto":"Reponer potasio IV"}]');
  perform pg_temp.guardar('e_vuelta2', (r ->> 'vuelta_id')::uuid);
end $$;
reset role;
alter table public.valoracion_vueltas disable trigger user;
update public.valoracion_vueltas set creado_en = creado_en - interval '11 minutes' where id = pg_temp.k('e_vuelta2');
alter table public.valoracion_vueltas enable trigger user;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000460d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_deshacer_vuelta('%s')$q$, pg_temp.k('e_vuelta2'))) like 'P0001:%';
end $$;

-- ── 6. Deshacer la respuesta de una interconsulta la reabre ─────────────────────
do $$
declare m uuid; i uuid; r jsonb; i2 uuid;
begin
  perform pg_temp.guardar('f', pg_temp.ingresar('Reabre', '4600000006', '106'));
  m := pg_temp.madre(pg_temp.k('f'), 'vpo');
  perform app.fn_pendiente_solicitar(m);
  perform app.fn_valoracion_no_apta(m, 'Nefropatía', 'pasa_a_otro_servicio', 'Nefrología');
  i := pg_temp.hijo(m, 'interconsulta');
  perform app.fn_pendiente_solicitar(i);
  r := app.fn_contestar_interconsulta(i, 'sin_pendientes', 'Ajustar dosis por función renal');
  assert pg_temp.fase(m) = 'revalorar';
  r := app.fn_deshacer_vuelta((r ->> 'vuelta_id')::uuid);
  i2 := (r ->> 'nodo_id')::uuid;
  assert i2 <> i and pg_temp.fase(i2) = 'revisar' and pg_temp.fase(m) = 'espera', r;
  assert (select nacio_en from public.pendientes where id = i2) = (select nacio_en from public.pendientes where id = i);
  assert not exists (select from jsonb_array_elements(app.hilos_de_valoracion() -> 'recomendaciones') x
                      where x ->> 'estancia_id' = pg_temp.k('f')::text);
end $$;

-- ── 7. No es candidato: a decisión de la jefatura ───────────────────────────────
do $$
declare m uuid; r jsonb;
begin
  perform pg_temp.guardar('g', pg_temp.ingresar('Jefatura', '4600000007', '107'));
  m := pg_temp.madre(pg_temp.k('g'), 'vpo');
  perform app.fn_pendiente_solicitar(m);
  r := app.fn_valoracion_no_apta(m, 'Riesgo prohibitivo', 'no_candidato', null, '[{"que":"otro","texto":"ignorado"}]');
  assert r ->> 'fase' = 'jefatura' and r -> 'hijos' = '[]'::jsonb, r;
  assert pg_temp.nodo(pg_temp.k('g'), m) #>> '{pelota,pelota}' = 'jefatura';
  assert pg_temp.abiertos(pg_temp.k('g'), 'vpo') = 1;
end $$;

-- ── 8. «No apto» capturado sin embudo tampoco se pierde ──────────────────────────
do $$
declare v public.valoraciones;
begin
  perform pg_temp.guardar('h', pg_temp.ingresar('Llegó', '4600000008', '108'));
  v := app.fn_capturar_valoracion(pg_temp.k('h'), 'vpa', 'no_apto', p_nota => 'Llegó con VPA no apta');
  assert pg_temp.abiertos(pg_temp.k('h'), 'vpa') = 1;
  assert pg_temp.fase(pg_temp.madre(pg_temp.k('h'), 'vpa')) = 'revalorar';
end $$;

-- ── 9. Un médico de base también contesta (1000; antes solo asignaba) ──────────────
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c3');
do $$
declare r text;
begin
  -- Contesta; se deshace aquí mismo para que lo que sigue no cambie.
  begin
    perform app.fn_valoracion_no_apta(pg_temp.madre(pg_temp.k('h'), 'vpa'), 'x', 'no_candidato');
    raise exception using errcode = 'P0099', message = 'contestó';
  exception when sqlstate 'P0099' then
    r := 'contestó';
  end;
  assert r = 'contestó';
end $$;
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c1');

-- ── 10. 0466: «Sin tiempo quirúrgico» ya no es motivo ────────────────────────────
do $$
begin
  assert pg_temp.error_de($q$select app.fn_detener_programar(gen_random_uuid(), 'tiempo_quirurgico')$q$) like '22023:%';
  assert not exists (select from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'app' and p.prosrc like '%tiempo_quirurgico%'
                        and p.proname in ('fn_detener_programar', 'fn_quitar_detencion', 'programar_json_de'));
end $$;
reset role;
do $$
begin
  -- Una viva con ese motivo ya no cabe en la tabla.
  assert pg_temp.error_de(format($q$insert into public.programar_detenciones (unidad_id, servicio_id, estancia_id,
      programar_id, motivo) values ('00000000-0000-0000-0000-0000000460a1', '00000000-0000-0000-0000-0000000460b1',
      '%s', '%s', 'tiempo_quirurgico')$q$, pg_temp.k('a'), pg_temp.k('a_vpo'))) like '23514:%';
end $$;

-- ── 11. 0466: «Se operan hoy» trae a todos los programados del corte ─────────────
do $$
declare v_corte date := (select corte from app.periodo_de_la_entrega());
begin
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, solicitante_id, estado,
                               diagnostico_cie10)
  select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', '00000000-0000-0000-0000-0000000460c1', 'programada', 'S72.0'
    from public.estancias e where e.id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('d'));
  insert into public.cirugia_preparacion (unidad_id, servicio_id, cirugia_id, estancia_id, fecha_cirugia)
  select c.unidad_id, c.servicio_id, c.id, c.estancia_id, v_corte
    from public.cirugias c where c.estancia_id in (pg_temp.k('a'), pg_temp.k('b'), pg_temp.k('d'));
  update public.estancias set grave = true, grave_motivo = 'Prueba' where id = pg_temp.k('a');
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000460d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000460c1');
do $$
declare sec jsonb; b jsonb; d jsonb;
begin
  select x into sec from jsonb_array_elements(app.entrega_de_guardia() -> 'secciones') x where x ->> 'clave' = 'programados';
  assert sec ->> 'titulo' = 'Se operan hoy', sec ->> 'titulo';
  -- Los tres: el «Apto» sin texto (a, grave también), el de recomendaciones de cardiología (b) y el de neumología (d).
  assert jsonb_array_length(sec -> 'pacientes') = 3, sec;
  select x into b from jsonb_array_elements(sec -> 'pacientes') x where x ->> 'estancia_id' = pg_temp.k('b')::text;
  assert b #>> '{valoraciones,vpo,nota}' = 'Continuar betabloqueador' and b #>> '{valoraciones,vpo,valoro}' = 'Cardiología', b;
  select x into d from jsonb_array_elements(sec -> 'pacientes') x where x ->> 'estancia_id' = pg_temp.k('d')::text;
  assert d -> 'otras_recomendaciones' = '[{"quien": "Neumología", "texto": "Nebulizaciones con salbutamol cada 8 h"}]'::jsonb, d;
end $$;

-- ── 12. La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000460f2');
do $$
declare b uuid; m uuid; r jsonb;
begin
  assert app.hilos_de_valoracion() -> 'nodos' = '[]'::jsonb
     and app.hilos_de_valoracion() -> 'recomendaciones' = '[]'::jsonb, app.hilos_de_valoracion();
  assert not exists (select from public.valoracion_vueltas) and not exists (select from public.valoracion_pedidos)
     and not exists (select from public.valoracion_pelotas);
  assert pg_temp.error_de(format($q$select app.fn_valoracion_no_apta('%s', 'x', 'no_candidato')$q$, pg_temp.k('a_vpo'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_contestar_interconsulta('%s', 'sin_pendientes', 'x')$q$, pg_temp.k('d_ic'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_agregar_pedido('%s', '[{"que":"esperar"}]')$q$, pg_temp.k('a_vpo'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_vuelta('%s')$q$, pg_temp.k('e_vuelta2'))) like 'P0002:%';
  -- Su propio hilo, con la misma clave de idempotencia que usó A: es por servicio.
  b := pg_temp.ingresar('Vecina', '4600000009', '201');
  m := pg_temp.madre(b, 'vpo');
  perform app.fn_pendiente_solicitar(m);
  r := app.fn_valoracion_no_apta(m, 'Anemia', 'revalora', null, '[{"que":"laboratorios","texto":"Biometría"}]',
                                 '00000000-0000-0000-0000-00000046aa01');
  assert r ->> 'repetida' = 'false' and r ->> 'fase' = 'espera', r;
  -- Solo lo suyo: la madre y su hijo (y la VPA que abrió la regla, si la abrió).
  assert (select count(*) from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n
           where n ->> 'madre_id' = m::text) = 2;
  assert not exists (select from jsonb_array_elements(app.hilos_de_valoracion() -> 'nodos') n
                      where n ->> 'estancia_id' <> b::text);
  assert (select count(*) from public.valoracion_vueltas) = 1;
end $$;

rollback;
