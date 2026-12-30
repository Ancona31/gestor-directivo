-- Pruebas de 0630 (t1; Ángel, 6 dic: «en Hb posquirúrgica debe salir el valor capturado»).
-- 1. El resultado queda ligado por id a SU pendiente, con dos del mismo tipo abiertos: Hb
--    posquirúrgica y «Actualizar laboratorios» (batería), VPA (valoración), pendiente simple y
--    transfusión (nota), y la foto (adjuntos.pendiente_id, ya por id).
-- 2. Lo cerrado sin resultado lo dice (sin enlace); lo anterior a 0630 usa la regla de lectura.
-- 3. Las lecturas lo traen: historial de la ficha (con «Desde el último pase»), «Lo último» del pase
--    y «Pendientes de hoy». La definición del último pase.
-- 4. La unidad vecina no ve ni toca nada.
-- Sin depender de la hora: todo es relativo a now() y al día de guardia que calcula la base.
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
create or replace function pg_temp.ingresar(nombre text, nss text, via public.via_ingreso default 'urgencias',
                                            protocolo boolean default false)
returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1990OR', p_requiere_protocolo => protocolo,
    p_cirujano_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000630e1'::uuid end,
    -- 1242: opera el jefe, que no puede ser tratante: se elige a un médico de base.
    p_medico_tratante_id => case when via = 'posquirurgico' then '00000000-0000-0000-0000-0000000630e2'::uuid end,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_ingreso_en => now() - interval '2 days',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
-- Lecturas como el dueño (sin RLS) para comprobar lo guardado.
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql security definer as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.res(id uuid) returns jsonb
language sql security definer as $$ select app.resultado_de_pendiente(p) from public.pendientes p where p.id = $1 $$;
create or replace function pg_temp.enlaces(id uuid) returns bigint
language sql security definer as $$ select count(*) from public.pendiente_resultados where pendiente_id = $1 $$;
create or replace function pg_temp.bateria_de(id uuid) returns uuid
language sql security definer as $$
  select bateria_id from public.pendiente_resultados where pendiente_id = $1 and bateria_id is not null $$;
create or replace function pg_temp.hoy() returns date
language sql security definer as $$ select app.dia_de_guardia_de('00000000-0000-0000-0000-0000000630b1', now()) $$;
create or replace function pg_temp.inicio(dia date) returns timestamptz
language sql security definer as $$ select app.inicio_de_guardia('00000000-0000-0000-0000-0000000630b1', dia) $$;
create or replace function pg_temp.confirmar_foto(archivo uuid) returns void
language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.archivos set subido_en = now(), sha256 = sha256(archivo::text::bytea) where id = archivo;
  set local session_replication_role = origin;
end $$;
-- Un visto del pase de un día anterior (la app solo marca el de hoy).
create or replace function pg_temp.visto_de(e uuid, persona uuid, dia date, en timestamptz) returns void
language sql security definer as $$
  insert into public.pase_vistos (unidad_id, servicio_id, estancia_id, persona_id, fecha, visto_en, pendientes_abiertos)
  select x.unidad_id, x.servicio_id, x.id, persona, dia, en, 0 from public.estancias x where x.id = e
$$;
-- Un pendiente cerrado ANTES de 0630 (sin enlace), con su batería: como quedaron los de staging.
create or replace function pg_temp.cerrado_antes(e uuid, t public.tipo_pendiente, creado timestamptz,
                                                 cerrado timestamptz, bateria_en timestamptz, hb numeric)
returns uuid
language plpgsql security definer as $$
declare x public.estancias; p uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  select * into x from public.estancias where id = e;
  set local session_replication_role = replica;
  insert into public.pendientes (id, unidad_id, servicio_id, estancia_id, tipo, descripcion, origen, estado,
                                 creado_en, nacio_en, proceso_desde, cerrado_en, cierre_decision, cierre_nota)
  values (p, x.unidad_id, x.servicio_id, x.id, t, 'Antes de 0630', 'manual', 'resuelto',
          creado, creado, creado, cerrado, 'hecho', 'Resultados capturados');
  insert into public.baterias_laboratorio (id, unidad_id, servicio_id, estancia_id, tomado_en, contexto, creado_en)
  values (b, x.unidad_id, x.servicio_id, x.id, bateria_en, 'posquirurgico', bateria_en);
  insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en, contexto, hb, bateria_id, creado_en)
  values (x.unidad_id, x.servicio_id, x.id, bateria_en, 'posquirurgico', hb, b, bateria_en);
  set local session_replication_role = origin;
  return p;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1, Mérida): jefe (e1, auth f1), Res Uno (c1/d1). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000630a1', 'Hospital de prueba A', 'America/Merida'),
  ('00000000-0000-0000-0000-0000000630a2', 'Hospital de prueba B', 'America/Mexico_City');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000630b1', '00000000-0000-0000-0000-0000000630a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000630b2', '00000000-0000-0000-0000-0000000630a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000630b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000630f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000630d' || n)::uuid, true from unnest(array[1, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000630e1', '00000000-0000-0000-0000-0000000630a1',
   '00000000-0000-0000-0000-0000000630b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000630f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000630e2', '00000000-0000-0000-0000-0000000630a1', '00000000-0000-0000-0000-0000000630b1', 'medico_base', 'Base Prueba A'),
  ('00000000-0000-0000-0000-0000000630c1', '00000000-0000-0000-0000-0000000630a1', '00000000-0000-0000-0000-0000000630b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000630c9', '00000000-0000-0000-0000-0000000630a2', '00000000-0000-0000-0000-0000000630b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000630c%';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000630b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000630b2') as b;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000630d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000630d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura y privilegios ────────────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_resultados'::regclass);
  assert not has_table_privilege('authenticated', 'public.pendiente_resultados', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('anon', 'public.pendiente_resultados', 'SELECT');
  assert has_function_privilege('authenticated', 'app.ultimo_pase_de(uuid, timestamptz)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.resultado_de_pendiente_id(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.resultado_anotar(uuid, text, uuid)', 'EXECUTE');
  -- Sus únicos incluyen el servicio.
  assert pg_get_indexdef('public.pendiente_resultados_bateria'::regclass) like '%(servicio_id, pendiente_id, bateria_id)%';
  assert pg_get_indexdef('public.pendiente_resultados_valoracion'::regclass) like '%(servicio_id, pendiente_id, valoracion_id)%';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000630d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000630c9');
select pg_temp.como('00000000-0000-0000-0000-0000000630d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000630c1');

-- ── 1a. Hb posquirúrgica: dos abiertas, cada captura queda en la suya ──────────
do $$
declare e uuid; a uuid; b uuid; r jsonb; b1 uuid; b2 uuid;
begin
  e := pg_temp.guardar('e', pg_temp.ingresar('Resultados', '6300000001', 'posquirurgico'));
  a := pg_temp.guardar('hb_a', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb posquirúrgica de la mañana',
                                                       '{"escrito": true}', gen_random_uuid())).id);
  b := pg_temp.guardar('hb_b', (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb posquirúrgica de la tarde',
                                                       '{"escrito": true}', gen_random_uuid())).id);
  r := app.fn_capturar_bateria(e, now() - interval '30 minutes', gen_random_uuid(), '{"hb": 9.1}', '[]', true,
                               null, null, a);
  b1 := pg_temp.guardar('b1', (r ->> 'bateria_id')::uuid);
  assert (pg_temp.p(a)).estado = 'resuelto', r::text;
  assert pg_temp.bateria_de(a) = b1 and pg_temp.enlaces(a) = 1;
  -- El resultado de la suya: Hb 9.1, en rojo (menor que la Hb baja del servicio, 10 de fábrica).
  r := pg_temp.res(a);
  assert r ->> 'ligado' = 'id', r::text;
  assert r -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 9.1, "fuera": true, "anulado": false}]', r::text;
  -- La otra: si la misma captura la cerró (regla de antes de 0606: «todas las del tipo»), quedó
  -- ligada a ESA batería; si sigue abierta (0606: «solo la más antigua»), no tiene enlace.
  if (pg_temp.p(b)).estado = 'abierto' then
    assert pg_temp.enlaces(b) = 0;
    assert pg_temp.res(b) is null;
  else
    assert pg_temp.bateria_de(b) = b1;
  end if;
end $$;

-- Segunda captura (otra sentencia, como en la app): la de la tarde queda con la suya, y la de la
-- mañana no gana una segunda batería.
do $$
declare e uuid := pg_temp.k('e'); r jsonb; nueva uuid;
begin
  if (pg_temp.p(pg_temp.k('hb_b'))).estado = 'abierto' then
    nueva := (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb posquirúrgica de control', '{"escrito": true}',
                                     gen_random_uuid())).id;
  else
    -- Sin la otra abierta (antes de 0606), una nueva para comprobar lo mismo.
    nueva := (app.fn_crear_pendiente(e, 'hb_posquirurgica', 'Hb posquirúrgica de control', '{"escrito": true}',
                                     gen_random_uuid())).id;
    perform pg_temp.guardar('hb_b', nueva);
  end if;
  r := app.fn_capturar_bateria(e, now() - interval '10 minutes', gen_random_uuid(), '{"hb": 11.4}', '[]', true,
                               null, null, pg_temp.k('hb_b'));
  perform pg_temp.guardar('b2', (r ->> 'bateria_id')::uuid);
  assert (pg_temp.p(pg_temp.k('hb_b'))).estado = 'resuelto', r::text;
  assert pg_temp.bateria_de(pg_temp.k('hb_b')) = pg_temp.k('b2');
  assert (pg_temp.res(pg_temp.k('hb_b'))) -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 11.4, "fuera": false}]';
  assert pg_temp.enlaces(pg_temp.k('hb_a')) = 1 and pg_temp.bateria_de(pg_temp.k('hb_a')) = pg_temp.k('b1'),
         'la de la mañana sigue con su batería';
end $$;

-- ── 1b. «Actualizar laboratorios» (rápido, uno abierto a la vez): cada uno con su batería ─
do $$
declare e uuid := pg_temp.k('e'); a uuid; r jsonb;
begin
  a := (app.fn_crear_pendiente(e, 'actualizar_labs')).id;
  perform pg_temp.guardar('act_a', a);
  r := app.fn_capturar_bateria(e, now() - interval '5 minutes', gen_random_uuid(), '{"plaquetas": 120000}',
                               '[{"nombre": "Urea", "valor": "0.9", "unidad": "mg/dL"}]', true, null, null, a);
  perform pg_temp.guardar('b3', (r ->> 'bateria_id')::uuid);
  assert pg_temp.bateria_de(a) = pg_temp.k('b3');
  r := pg_temp.res(a);
  assert r -> 'labs' -> 0 -> 'valores' @> '[{"clave": "plaquetas", "valor": 120000, "fuera": true}]', r::text;
  assert r -> 'labs' -> 0 -> 'otros' @> '[{"nombre": "Urea", "valor": "0.9", "unidad": "mg/dL"}]', r::text;
end $$;
do $$
declare b uuid; r jsonb;
begin
  -- Uno nuevo del mismo tipo, cerrado con otra captura sin decir el pendiente (la captura suelta de
  -- la ficha lo cierra por tipo): queda con la suya, y el primero no gana otra.
  b := (app.fn_crear_pendiente(pg_temp.k('e'), 'actualizar_labs')).id;
  r := app.fn_capturar_bateria(pg_temp.k('e'), now() - interval '4 minutes', gen_random_uuid(), '{"glucosa": 250}');
  assert (pg_temp.p(b)).estado = 'resuelto';
  assert pg_temp.bateria_de(b) = (r ->> 'bateria_id')::uuid;
  assert (pg_temp.res(b)) -> 'labs' -> 0 -> 'valores' @> '[{"clave": "glucosa", "valor": 250, "fuera": true}]';
  assert pg_temp.enlaces(pg_temp.k('act_a')) = 1, 'el primero sigue con la suya';
end $$;

-- ── 1c. Valoración (VPA): ligada a su pendiente; la captura de otra estancia no ─
do $$
declare e uuid; vpa uuid; v public.valoraciones; r jsonb;
begin
  e := pg_temp.guardar('ep', pg_temp.ingresar('Protocolo', '6300000002', 'urgencias', true));
  select id into vpa from public.pendientes where estancia_id = e and tipo = 'vpa' and estado = 'abierto';
  assert vpa is not null, 'la VPA nace con el protocolo';
  perform pg_temp.guardar('vpa', vpa);
  v := app.fn_capturar_valoracion(e, 'vpa', 'apto_con_recomendaciones', null, 'ASA II', 'Ayuno de 8 horas',
                                  gen_random_uuid(), vpa);
  assert (pg_temp.p(vpa)).estado = 'resuelto';
  r := pg_temp.res(vpa);
  assert r ->> 'ligado' = 'id', r::text;
  assert r -> 'valoraciones' @> jsonb_build_array(jsonb_build_object(
           'tipo', 'vpa', 'resultado', 'apto_con_recomendaciones', 'riesgo', 'ASA II', 'nota', 'Ayuno de 8 horas')), r::text;
  -- La Hb de la primera estancia no ganó esta valoración.
  assert not exists (select from public.pendiente_resultados x
                      where x.valoracion_id = v.id and x.pendiente_id <> vpa);
end $$;

-- ── 1d. Pendiente simple y transfusión: la nota de cada uno es suya ────────────
do $$
declare e uuid := pg_temp.k('e'); a uuid; b uuid; t1 uuid; t2 uuid;
begin
  a := (app.fn_crear_pendiente(e, 'otro', 'Cultivo de herida', '{"escrito": true}', gen_random_uuid())).id;
  b := (app.fn_crear_pendiente(e, 'otro', 'Cultivo de punta de catéter', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_decidir_pendiente(a, 'hecho', 'Folio del cultivo de herida es el 1025');
  assert (pg_temp.p(a)).cierre_nota = 'Folio del cultivo de herida es el 1025';
  assert (pg_temp.p(b)).estado = 'abierto' and (pg_temp.p(b)).cierre_nota is null;
  perform pg_temp.guardar('otro_a', a);
  -- Cerrado sin nota ni foto: sin resultado (la pantalla dice «Completado sin resultado capturado»).
  perform app.fn_decidir_pendiente(b, 'hecho', null);
  assert (pg_temp.p(b)).cierre_nota is null and pg_temp.res(b) = '{}'::jsonb, pg_temp.res(b)::text;
  perform pg_temp.guardar('otro_b', b);
  -- Transfundir: dos escritos, «Ya se transfundió» con su nota cada uno.
  t1 := (app.fn_crear_pendiente(e, 'transfundir', 'Transfundir 1 PG', '{"escrito": true}', gen_random_uuid())).id;
  t2 := (app.fn_crear_pendiente(e, 'transfundir', 'Transfundir 2 PG', '{"escrito": true}', gen_random_uuid())).id;
  perform app.fn_pendiente_solicitar(t1, gen_random_uuid());
  perform app.fn_decidir_pendiente(t1, 'hecho', '1 paquete globular');
  assert (pg_temp.p(t1)).cierre_nota = '1 paquete globular' and (pg_temp.p(t2)).estado = 'abierto';
  -- Su resultado dice cómo se pidió (entregada sin hoja) y no gana enlaces de laboratorio.
  assert (pg_temp.res(t1)) -> 'solicitud' ->> 'modo' = 'sin_imprimir', pg_temp.res(t1)::text;
  assert pg_temp.enlaces(t1) = 0 and pg_temp.res(t2) is null;
end $$;

-- ── 1e. Foto: la de cada curación de una serie con foto queda en la suya ───────
do $$
declare e uuid := pg_temp.k('e'); r jsonb; v1 uuid; a uuid;
begin
  r := app.fn_serie_crear(e, 'curacion', p_frecuencia => 'diario', p_exige_foto => true, p_clave => gen_random_uuid());
  v1 := (r ->> 'pendiente_id')::uuid;
  a := (app.fn_crear_pendiente(e, 'curacion', 'Curación del otro pie', '{"escrito": true}', gen_random_uuid())).id;
  r := app.fn_reservar_adjunto(e, 'estudio', 'image/jpeg', 120000, p_modalidad => 'otro', p_pendiente => v1);
  perform pg_temp.confirmar_foto((r ->> 'archivo_id')::uuid);
  perform app.fn_resolver_pendiente(v1);
  assert (pg_temp.p(v1)).estado = 'resuelto';
  r := app.historial_pendientes(e);
  assert (select jsonb_array_length(x -> 'fotos') from jsonb_array_elements(r -> 'otros') x
           where x ->> 'id' = v1::text) = 1, 'la vuelta trae su foto';
  assert not exists (select from public.adjuntos j where j.pendiente_id = a), 'la otra no tiene foto';
end $$;

-- ── 2. Lo cerrado antes de 0630: regla de lectura determinista ─────────────────
reset role;
do $$
declare e uuid := pg_temp.k('e'); misma uuid; cerca uuid; nada uuid; t timestamptz := now() - interval '3 days';
begin
  -- a) La batería se creó en la misma transacción que el cierre (mismo instante).
  misma := pg_temp.cerrado_antes(e, 'hb_posquirurgica', t, t + interval '2 hours', t + interval '2 hours', 8.7);
  -- b) No: la última con Hb entre su nacimiento y su cierre.
  cerca := pg_temp.cerrado_antes(e, 'hb_posquirurgica', t + interval '3 hours', t + interval '5 hours',
                                 t + interval '4 hours', 10.6);
  -- c) Una TSH cerrada sin TSH capturada: sin resultado.
  nada := pg_temp.cerrado_antes(e, 'tomar_tsh', t + interval '6 hours', t + interval '7 hours',
                                t + interval '6 hours 30 minutes', 12.0);
  assert app.resultados_ligados_desde() > t + interval '7 hours';
  perform pg_temp.guardar('misma', misma);
  perform pg_temp.guardar('cerca', cerca);
  perform pg_temp.guardar('nada', nada);
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000630d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000630c1');
do $$
declare r jsonb;
begin
  r := pg_temp.res(pg_temp.k('misma'));
  assert r ->> 'ligado' = 'misma_captura' and r -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 8.7}]', r::text;
  r := pg_temp.res(pg_temp.k('cerca'));
  assert r ->> 'ligado' = 'aproximado' and r -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 10.6}]', r::text;
  r := pg_temp.res(pg_temp.k('nada'));
  assert r -> 'labs' is null and r ->> 'ligado' is null, r::text;
  assert pg_temp.enlaces(pg_temp.k('misma')) = 0, 'la regla de lectura no escribe nada';
end $$;

-- ── 3. Lecturas: historial (y su último pase), pase de visita, pendientes de hoy ─
do $$
declare e uuid := pg_temp.k('e'); h jsonb; x jsonb; u jsonb; hoy date := pg_temp.hoy();
begin
  h := app.historial_pendientes(e);
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = pg_temp.k('hb_a')::text;
  assert x -> 'resultado' -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 9.1}]', x::text;
  select o into x from jsonb_array_elements(h -> 'otros') o where o ->> 'id' = pg_temp.k('otro_a')::text;
  assert x ->> 'cierre_nota' = 'Folio del cultivo de herida es el 1025', x::text;
  -- Sin pase anterior: desde las 07:00 del día de guardia de ayer (ingresó hace dos días).
  assert (h -> 'ultimo_pase' ->> 'de_pase')::boolean is false, h -> 'ultimo_pase';
  assert (h -> 'ultimo_pase' ->> 'desde')::timestamptz
         = pg_temp.inicio(hoy - 1), h -> 'ultimo_pase';
  -- «Lo último» del pase trae el resultado del cerrado.
  select o into u from jsonb_array_elements(app.pase_de_visita() -> 'ultimos') o
   where o ->> 'estancia_id' = e::text and o ->> 'clase' = 'pendiente' order by (o ->> 'en')::timestamptz desc limit 1;
  assert u ? 'resultado', u::text;
  -- «Pendientes de hoy»: lo cerrado con su resultado; lo abierto, sin él.
  select o into u from jsonb_array_elements(app.pendientes_de_hoy() -> 'pedidos') o
   where o ->> 'id' = pg_temp.k('hb_a')::text;
  assert u -> 'resultado' -> 'labs' -> 0 -> 'valores' @> '[{"clave": "hb", "valor": 9.1}]', u::text;
  assert not exists (select from jsonb_array_elements(app.pendientes_de_hoy() -> 'pedidos') o
                      where o ->> 'estado' = 'abierto' and o -> 'resultado' <> 'null'::jsonb);
end $$;

-- El último pase: el primer visto del día de guardia anterior más reciente; el de hoy no cuenta.
reset role;
select pg_temp.visto_de(pg_temp.k('e'), '00000000-0000-0000-0000-0000000630e1', pg_temp.hoy() - 2,
                        pg_temp.inicio(pg_temp.hoy() - 2) + interval '1 hour');
select pg_temp.visto_de(pg_temp.k('e'), '00000000-0000-0000-0000-0000000630c1', pg_temp.hoy() - 1,
                        pg_temp.inicio(pg_temp.hoy() - 1) + interval '3 hours');
select pg_temp.visto_de(pg_temp.k('e'), '00000000-0000-0000-0000-0000000630e1', pg_temp.hoy() - 1,
                        pg_temp.inicio(pg_temp.hoy() - 1) + interval '2 hours');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000630d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000630c1');
select app.fn_pase_visto(pg_temp.k('e'));
do $$
declare u jsonb := app.ultimo_pase_de(pg_temp.k('e'), now()); hoy date := pg_temp.hoy();
begin
  assert (u ->> 'de_pase')::boolean and (u ->> 'dia')::date = hoy - 1, u::text;
  assert (u ->> 'desde')::timestamptz
         = pg_temp.inicio(hoy - 1) + interval '2 hours', u::text;
  assert u ->> 'por' = 'Jefe Prueba A', u::text;
end $$;

-- ── 4. La unidad vecina no ve ni toca nada ─────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000630d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000630c9');
do $$
declare h jsonb; r jsonb; eb uuid; vb uuid;
begin
  assert (select count(*) from public.pendiente_resultados) = 0, 'no ve los enlaces de la otra unidad';
  assert app.ultimo_pase_de(pg_temp.k('e'), now()) is null;
  h := app.historial_pendientes(pg_temp.k('e'));
  assert h -> 'otros' = '[]'::jsonb and h -> 'ultimo_pase' = 'null'::jsonb, h::text;
  -- Aun con la fila en la mano, el resultado no se le muestra (la RLS de baterías y enlaces).
  r := app.resultado_de_pendiente(pg_temp.p(pg_temp.k('hb_a')));
  assert r -> 'labs' is null, r::text;
  assert pg_temp.error_de(format($q$insert into public.pendiente_resultados
           (unidad_id, servicio_id, estancia_id, pendiente_id, bateria_id) values (%L, %L, %L, %L, %L)$q$,
           '00000000-0000-0000-0000-0000000630a1', '00000000-0000-0000-0000-0000000630b1', pg_temp.k('e'),
           pg_temp.k('hb_b'), pg_temp.k('b1'))) like '42501:%';
  -- Su propia captura en su paciente no se liga con nada de A. (0640: la Hb posquirúrgica solo
  -- nace en un operado: se le registra su cirugía realizada, como dueño.)
  eb := pg_temp.ingresar('Vecino', '6300000009');
  reset role;
  insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado, entrada_quirofano,
                               salida_quirofano)
  select x.unidad_id, x.servicio_id, x.paciente_id, x.id, 'piso', 'realizada', now() - interval '5 hours',
         now() - interval '3 hours'
    from public.estancias x where x.id = eb;
  set local role authenticated;
  vb := (app.fn_crear_pendiente(eb, 'hb_posquirurgica', 'Hb posquirúrgica', '{"escrito": true}', gen_random_uuid())).id;
  r := app.fn_capturar_bateria(eb, now() - interval '10 minutes', gen_random_uuid(), '{"hb": 12.0}', '[]', true,
                               null, null, vb);
  assert (select count(*) from public.pendiente_resultados) = 1, 've solo el suyo';
  assert pg_temp.bateria_de(vb) = (r ->> 'bateria_id')::uuid;
  -- Pedir el pendiente de A en su captura: no existe para él.
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now() - interval '5 minutes', %L, '{"hb": 7}',
           '[]', true, null, null, %L)$q$, eb, gen_random_uuid(), pg_temp.k('hb_b'))) like 'P0002:%';
end $$;
-- Y en A nada cambió por la vecina.
do $$
begin
  assert pg_temp.enlaces(pg_temp.k('hb_a')) = 1 and pg_temp.bateria_de(pg_temp.k('hb_a')) = pg_temp.k('b1');
end $$;

rollback;
