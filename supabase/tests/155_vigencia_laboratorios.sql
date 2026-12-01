-- Pruebas de 0155–0157: vigencia de los laboratorios prequirúrgicos (30 días desde la fecha de
-- toma, por día de calendario de Mérida), sus efectos (semáforo, renglón del protocolo, renace
-- "Pedir laboratorios" sin heredar el nacimiento, "Programar" condicionado), el plazo que cambia
-- el jefe, la programación del tablero del jefe (listos y condicionados), la condición en la
-- alerta de pendientes antiguos y la hoja de laboratorio que nunca sustituye la captura.
-- Independiente de la hora: las tomas se fijan por DÍA de Mérida relativo a hoy (con hora de la
-- mañana del día de la toma, nunca futura) y la regla pura se prueba con instantes fijos que
-- cruzan el día 30, la medianoche de Mérida (≠ UTC) y el cambio de mes. Corre con bd-reloj.sh.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;  -- persona y datos propios en dos sentencias (0171)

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
-- 07:00 de Mérida de hace `dias` días (si hoy aún no son las 07:00, el instante actual).
create or replace function pg_temp.dia(dias int) returns timestamptz
language sql stable as $$
  select least(((app.fecha_merida(now()) - dias)::timestamp + time '07:00') at time zone 'America/Merida', now())
$$;
create or replace function pg_temp.ingresar(nombre text, nss text, cama text, hace int) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de tibia derecha',
    p_diagnostico_cie10 => 'S82.2', p_lado => 'derecho', p_cama => cama, p_ingreso_en => pg_temp.dia(hace),
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.e(estancia uuid) returns public.estancias
language sql as $$ select * from public.estancias where id = estancia $$;
create or replace function pg_temp.abiertos(estancia uuid, t public.tipo_pendiente) returns integer
language sql as $$ select count(*)::integer from public.pendientes where estancia_id = estancia and tipo = t and estado = 'abierto' $$;
create or replace function pg_temp.prog(estancia uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where estancia_id = estancia and tipo = 'programar_cirugia' and estado = 'abierto' $$;
-- Protocolo completo (joven sin crónicas: sin VPO/VPA) con la toma del día indicado.
create or replace function pg_temp.completar(estancia uuid, tomado timestamptz) returns void
language plpgsql as $$
declare x record;
begin
  perform app.fn_capturar_bateria(estancia, tomado, gen_random_uuid(), '{"hb": 12.5, "tp_seg": 12, "plaquetas": 250000}');
  for x in select id from public.pendientes
            where estancia_id = estancia and estado = 'abierto' and tipo in ('ecg', 'rx_lesion', 'rx_torax') loop
    perform app.fn_decidir_pendiente(x.id, 'hecho');
  end loop;
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000155a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000155a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000155b1', '00000000-0000-0000-0000-0000000155a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000155b2', '00000000-0000-0000-0000-0000000155a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000155b1', '00000000-0000-0000-0000-0000000155a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000155b2', '00000000-0000-0000-0000-0000000155a2', 10, '{}');
insert into public.camas (unidad_id, servicio_id, identificador, orden)
  select '00000000-0000-0000-0000-0000000155a1', '00000000-0000-0000-0000-0000000155b1', (100 + n)::text, n
    from generate_series(1, 6) n;
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000155f1', false), ('00000000-0000-0000-0000-0000000155f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000155d' || n)::uuid, true from generate_series(1, 2) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000155e1', '00000000-0000-0000-0000-0000000155a1',
   '00000000-0000-0000-0000-0000000155b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000155f1'),
  ('00000000-0000-0000-0000-0000000155e2', '00000000-0000-0000-0000-0000000155a2',
   '00000000-0000-0000-0000-0000000155b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000155f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000155c1', '00000000-0000-0000-0000-0000000155a1', '00000000-0000-0000-0000-0000000155b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000155c1', '00000000-0000-0000-0000-0000000155a1', '00000000-0000-0000-0000-0000000155b1', null, 'R2');
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000155b1', 'personal') as a;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000155d1', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_configurar_vigencia_labs(integer)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.programacion_servicio()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_configurar_vigencia_labs(integer)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.programacion_servicio()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.vencer_laboratorios(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.bateria_tiene_valores(uuid)', 'EXECUTE');
  -- De fábrica: 30 días.
  assert (app.config_censo('00000000-0000-0000-0000-0000000155b1') ->> 'vigencia_labs_dias')::int = 30;
end $$;

-- ── 1. La regla pura: día 30, medianoche de Mérida y cambio de mes ──────────────
do $$
begin
  -- Toma el 31 oct a las 23:30 de Mérida (= 1 nov 05:30 UTC): cuenta el 31 oct.
  assert app.lab_dias_restantes('2026-10-31 23:30-06', 30, '2026-11-30 23:59-06') = 0, 'día 30: vence hoy, vigente';
  assert app.lab_dias_restantes('2026-10-31 23:30-06', 30, '2026-12-01 00:00:30-06') = -1, 'día 31: vencido';
  assert app.lab_dias_restantes('2026-10-31 23:30-06', 30, '2026-11-01 00:10-06') = 29;
  -- Una toma a las 03:00 UTC del 1 nov es del 31 oct en Mérida (no del 1 nov).
  assert app.lab_dias_restantes('2026-11-01 03:00Z', 30, '2026-12-01 05:59Z') = 0,
    '1 dic 05:59 UTC = 30 nov 23:59 Mérida: vence hoy aunque en UTC ya sea 1 dic';
  assert app.lab_dias_restantes('2026-11-01 03:00Z', 30, '2026-12-01 06:01Z') = -1,
    '1 dic 00:01 Mérida: vencida';
  -- Toma del 1 nov (primera hora): vigente todo el 1 dic, vencida el 2 dic.
  assert app.lab_dias_restantes('2026-11-01 00:10-06', 30, '2026-12-01 23:59-06') = 0;
  assert app.lab_dias_restantes('2026-11-01 00:10-06', 30, '2026-12-02 00:01-06') = -1;
  -- Fin de año y febrero.
  assert app.lab_dias_restantes('2026-12-15 10:00-06', 30, '2027-01-14 23:00-06') = 0;
  assert app.lab_dias_restantes('2027-01-30 10:00-06', 30, '2027-03-01 08:00-06') = 0;
  assert app.lab_dias_restantes('2027-01-30 10:00-06', 30, '2027-03-02 08:00-06') = -1;
  -- Plazo inválido: el de fábrica no; nunca menos de 1 día.
  assert app.lab_dias_restantes('2026-11-01 10:00-06', 0, '2026-11-02 10:00-06') = 0;
  assert app.lab_dias_restantes('2026-11-01 10:00-06', null, '2026-12-01 10:00-06') = 0;
  -- El motivo.
  assert app.texto_labs_vencidos('{"vencidos": ["hb", "tp", "plaquetas"], "dias": 30}')
         = 'Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)';
end $$;

-- ── 2. Por vencer: la toma de hace 30 días sigue vigente (vence hoy) ─────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000155d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000155c1');
do $$
declare v jsonb; f jsonb;
begin
  perform pg_temp.guardar('hoy', pg_temp.ingresar('VenceHoy', '1550000001', '101', 31));
  perform pg_temp.completar(pg_temp.k('hoy'), pg_temp.dia(30));
  v := app.vigencia_labs(pg_temp.e(pg_temp.k('hoy')));
  assert (v ->> 'aplica')::boolean and (v ->> 'dias')::int = 30 and (v ->> 'restantes')::int = 0
     and v -> 'vencidos' = '[]'::jsonb, v::text;
  assert (v #>> '{labs,hb,vence_el}')::date = app.fecha_merida(now()), v::text;
  -- Protocolo completo: listo para programar y nace "Programar" listo.
  assert (pg_temp.e(pg_temp.k('hoy'))).estado = 'listo_para_programar';
  assert (pg_temp.prog(pg_temp.k('hoy'))).datos ->> 'condicion' = 'listo';
  assert pg_temp.abiertos(pg_temp.k('hoy'), 'labs_prequirurgicos') = 0;
  -- La ficha trae la vigencia.
  select app.censo_fila(e) into f from public.estancias e where e.id = pg_temp.k('hoy');
  assert (f #>> '{vigencia_labs,restantes}')::int = 0, f -> 'vigencia_labs';
  -- La toma de hace 31 días: al capturarla ya está vencida, no cierra "Pedir laboratorios".
  perform pg_temp.guardar('ya', pg_temp.ingresar('YaVencida', '1550000002', '102', 31));
  perform pg_temp.completar(pg_temp.k('ya'), pg_temp.dia(31));
  assert (app.vigencia_labs(pg_temp.e(pg_temp.k('ya'))) -> 'vencidos') = '["hb", "tp", "plaquetas"]'::jsonb;
  assert pg_temp.abiertos(pg_temp.k('ya'), 'labs_prequirurgicos') = 1, 'sigue el pedido original';
  assert (pg_temp.e(pg_temp.k('ya'))).estado = 'recien_ingresado';
  assert (pg_temp.prog(pg_temp.k('ya'))).id is null, 'con laboratorios vencidos no nace "Programar"';
  assert app.semaforo_prequirurgico(pg_temp.e(pg_temp.k('ya'))) @> '{"motivos": [{"clave": "labs_vencidos", "nivel": "amarillo"}]}';
end $$;

-- ── 3. Vencen con el reloj (la toma envejece un día como dueño) ──────────────────
reset role;
alter table public.laboratorios disable trigger user;
alter table public.baterias_laboratorio disable trigger user;
update public.laboratorios set tomado_en = tomado_en - interval '1 day' where estancia_id = pg_temp.k('hoy');
update public.baterias_laboratorio set tomado_en = tomado_en - interval '1 day' where estancia_id = pg_temp.k('hoy');
alter table public.laboratorios enable trigger user;
alter table public.baterias_laboratorio enable trigger user;
-- Lo de antes también es de ayer (en una transacción todo tiene el mismo now()).
alter table public.pendientes disable trigger user;
update public.pendientes
   set creado_en = creado_en - interval '1 day', nacio_en = nacio_en - interval '1 day',
       proceso_desde = proceso_desde - interval '1 day', cerrado_en = cerrado_en - interval '1 day'
 where estancia_id = pg_temp.k('hoy');
alter table public.pendientes enable trigger user;
alter table public.programar_eventos disable trigger user;
update public.programar_eventos set creado_en = creado_en - interval '1 day' where estancia_id = pg_temp.k('hoy');
alter table public.programar_eventos enable trigger user;
select pg_temp.guardar('prog_hoy', (pg_temp.prog(pg_temp.k('hoy'))).id);

-- 3a. EN LA LECTURA (sin que corra ninguna sincronización): ya se ve vencido.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000155d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000155c1');
do $$
declare f jsonb; h jsonb; lab jsonb;
begin
  -- La base aún no se entera (nadie tocó al paciente)…
  assert (pg_temp.e(pg_temp.k('hoy'))).estado = 'listo_para_programar';
  assert pg_temp.abiertos(pg_temp.k('hoy'), 'labs_prequirurgicos') = 0;
  -- … pero la lectura sí: semáforo, "Programar" en vivo, vigencia y el renglón del protocolo.
  select app.censo_fila(e) into f from public.estancias e where e.id = pg_temp.k('hoy');
  assert f -> 'semaforo' @> '{"color": "amarillo", "motivos": [{"clave": "labs_vencidos"}]}', f -> 'semaforo';
  assert f #>> '{programar,ahora,cumple}' = 'false'
     and f #>> '{programar,ahora,motivos,0}' = 'Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)', f -> 'programar';
  assert (f #>> '{vigencia_labs,restantes}')::int = -1;
  h := app.historial_pendientes(pg_temp.k('hoy'));
  select x into lab from jsonb_array_elements(h -> 'protocolo') x where x ->> 'tipo' = 'labs_prequirurgicos';
  assert (lab ->> 'vencido')::boolean and lab ->> 'estado' = 'resuelto', h -> 'protocolo';
  -- Los demás renglones hechos no llevan la marca.
  assert not exists (select from jsonb_array_elements(h -> 'protocolo') x
                      where x ->> 'tipo' in ('ecg', 'rx_torax') and x ? 'vencido');
end $$;

-- 3b. La sincronización (pg_cron a las 00:02 y cada hora) renace el pendiente y condiciona.
reset role;
select app.sincronizar_programar_todos() > 0;
do $$
declare p public.pendientes; l public.pendientes; antes public.pendientes; h jsonb;
begin
  p := pg_temp.prog(pg_temp.k('hoy'));
  assert p.id = pg_temp.k('prog_hoy'), 'el mismo "Programar": no se borra';
  assert p.datos ->> 'condicion' = 'condicionado'
     and p.datos -> 'motivos' = '["Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)"]'::jsonb, p::text;
  assert (pg_temp.e(pg_temp.k('hoy'))).estado = 'recien_ingresado';
  -- Renace "Pedir laboratorios": de regla, clave del vencimiento, nacimiento PROPIO (no hereda).
  select * into l from public.pendientes where estancia_id = pg_temp.k('hoy') and tipo = 'labs_prequirurgicos' and estado = 'abierto';
  select * into antes from public.pendientes where estancia_id = pg_temp.k('hoy') and tipo = 'labs_prequirurgicos' and estado <> 'abierto';
  assert l.origen = 'regla' and l.regla_clave = 'labs_vencidos_' || to_char(app.fecha_merida(now()) - 1, 'YYYYMMDD'), l::text;
  assert l.nacio_de is null and l.nacio_en = l.creado_en and l.nacio_en > antes.nacio_en, l::text;
  assert l.descripcion = 'Los anteriores vencieron' and (l.datos #>> '{vencimiento,vencio_el}')::date = app.fecha_merida(now()), l::text;
  -- Idempotente.
  perform app.sincronizar_programar_todos();
  assert pg_temp.abiertos(pg_temp.k('hoy'), 'labs_prequirurgicos') = 1;
  assert (select count(*) from public.programar_eventos where pendiente_id = p.id and tipo = 'condicionado') = 1;
  -- El protocolo muestra el nuevo abierto; los de antes pasan a "otros" (completados).
  h := app.historial_pendientes(pg_temp.k('hoy'));
  assert (select count(*) from jsonb_array_elements(h -> 'protocolo') x where x ->> 'tipo' = 'labs_prequirurgicos') = 1
     and (select x ->> 'estado' from jsonb_array_elements(h -> 'protocolo') x where x ->> 'tipo' = 'labs_prequirurgicos') = 'abierto', h;
  assert exists (select from jsonb_array_elements(h -> 'otros') x where x ->> 'id' = antes.id::text), h -> 'otros';
  -- "Programar" no repite el motivo del pedido renacido.
  assert app.protocolo_para_programar(pg_temp.e(pg_temp.k('hoy'))) -> 'motivos'
         = '["Laboratorios vencidos: Hb, TP, plaquetas (más de 30 días)"]'::jsonb;
end $$;

-- 3c. Tablero del jefe: "Programar" condicionado (desde cuándo, nacimiento, motivos) y sin
--     alerta propia en pendientes antiguos.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000155f1');
do $$
declare t jsonb; r jsonb; a jsonb;
begin
  t := app.programacion_servicio();
  select x into r from jsonb_array_elements(t -> 'programar') x where x ->> 'estancia_id' = pg_temp.k('hoy')::text;
  assert r ->> 'condicion' = 'condicionado' and r ->> 'cama' = '101' and r ->> 'nombre' = 'Paciente VenceHoy'
     and r #>> '{diagnostico,cie10}' = 'S82.2' and r #>> '{diagnostico,texto}' = 'Fractura de tibia derecha', r::text;
  assert (r ->> 'condicionado_desde')::timestamptz <= now() and r ->> 'listo_desde' is null, r::text;
  assert (r ->> 'nacio_en')::timestamptz = (select nacio_en from public.pendientes where id = pg_temp.k('prog_hoy'));
  assert r -> 'motivos' ->> 0 like 'Laboratorios vencidos%';
  -- "YaVencida" no tiene "Programar": no aparece.
  assert not exists (select from jsonb_array_elements(t -> 'programar') x where x ->> 'estancia_id' = pg_temp.k('ya')::text);
  a := app.pendientes_antiguos();
  assert (select x ->> 'condicion' from jsonb_array_elements(a -> 'pendientes') x
           where x ->> 'pendiente_id' = pg_temp.k('prog_hoy')::text) = 'condicionado', a;
  assert (select x ->> 'condicion' from jsonb_array_elements(a -> 'pendientes') x
           where x ->> 'tipo' = 'labs_prequirurgicos' limit 1) is null;
end $$;
-- El jefe de otro servicio no ve nada; el residente no puede leerlo.
select pg_temp.como('00000000-0000-0000-0000-0000000155f2');
do $$ begin assert app.programacion_servicio() -> 'programar' = '[]'::jsonb; end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000155d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000155c1');
do $$ begin assert pg_temp.error_de('select app.programacion_servicio()') like '42501:%'; end $$;

-- ── 4. Recaptura: parcial no basta; completa vuelve a listo con el MISMO nacimiento ─
do $$
declare p public.pendientes;
begin
  perform app.fn_capturar_bateria(pg_temp.k('hoy'), now(), gen_random_uuid(), '{"hb": 12.9}');
  assert pg_temp.abiertos(pg_temp.k('hoy'), 'labs_prequirurgicos') = 1, 'TP y plaquetas siguen vencidos';
  assert (pg_temp.prog(pg_temp.k('hoy'))).datos -> 'motivos' ->> 0 = 'Laboratorios vencidos: TP, plaquetas (más de 30 días)';
  perform app.fn_capturar_bateria(pg_temp.k('hoy'), now(), gen_random_uuid(), '{"tp_seg": 12.4, "plaquetas": 230000}');
  assert pg_temp.abiertos(pg_temp.k('hoy'), 'labs_prequirurgicos') = 0;
  assert (pg_temp.e(pg_temp.k('hoy'))).estado = 'listo_para_programar';
  p := pg_temp.prog(pg_temp.k('hoy'));
  assert p.id = pg_temp.k('prog_hoy') and p.datos ->> 'condicion' = 'listo', p::text;
  assert app.historial_pendientes(pg_temp.k('hoy')) -> 'protocolo' @> '[{"tipo": "labs_prequirurgicos", "estado": "resuelto"}]';
  assert not exists (select from jsonb_array_elements(app.historial_pendientes(pg_temp.k('hoy')) -> 'protocolo') x
                      where x ? 'vencido');
end $$;

-- ── 5. Listo en el tablero ───────────────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000155f1');
do $$
declare r jsonb;
begin
  select x into r from jsonb_array_elements(app.programacion_servicio() -> 'programar') x
   where x ->> 'estancia_id' = pg_temp.k('hoy')::text;
  assert r ->> 'condicion' = 'listo' and (r ->> 'listo_desde')::timestamptz <= now()
     and r ->> 'condicionado_desde' is null, r::text;
  -- Pendientes antiguos: ahora es "listo".
  assert (select x ->> 'condicion' from jsonb_array_elements(app.pendientes_antiguos() -> 'pendientes') x
           where x ->> 'pendiente_id' = pg_temp.k('prog_hoy')::text) = 'listo';
end $$;

-- ── 6. Condicionado a mano: faltantes y quién lo pidió en el tablero ─────────────
select pg_temp.como('00000000-0000-0000-0000-0000000155d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000155c1');
select app.fn_condicionar_programar(pg_temp.k('prog_hoy'), '{valoracion_otro_servicio}', null, 'anestesiologia') is not null;
select pg_temp.como('00000000-0000-0000-0000-0000000155f1');
do $$
declare r jsonb;
begin
  select x into r from jsonb_array_elements(app.programacion_servicio() -> 'programar') x
   where x ->> 'estancia_id' = pg_temp.k('hoy')::text;
  assert r ->> 'condicion' = 'condicionado' and r ->> 'pidio' = 'anestesiologia', r::text;
  assert jsonb_array_length(r -> 'faltantes') = 1 and r #>> '{faltantes,0,faltante}' = 'valoracion_otro_servicio'
     and r #>> '{faltantes,0,nacio_en}' is not null, r -> 'faltantes';
end $$;

-- ── 7. El jefe cambia la vigencia ────────────────────────────────────────────────
do $$
begin
  assert app.fn_configurar_vigencia_labs(45) = 45;
  assert (app.config_censo('00000000-0000-0000-0000-0000000155b1') ->> 'vigencia_labs_dias')::int = 45;
  assert (app.config_censo('00000000-0000-0000-0000-0000000155b2') ->> 'vigencia_labs_dias')::int = 30;
  -- La de hace 31 días ya no está vencida: el "Pedir laboratorios" que había renacido… (no hay en
  -- "ya": el suyo es el original) y el semáforo deja de decirlo.
  assert app.vigencia_labs(pg_temp.e(pg_temp.k('ya'))) -> 'vencidos' = '[]'::jsonb;
  assert pg_temp.error_de('select app.fn_configurar_vigencia_labs(0)') like '22023:%';
  assert pg_temp.error_de('select app.fn_configurar_vigencia_labs(181)') like '22023:%';
  assert app.fn_configurar_vigencia_labs(30) = 30;
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000155d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000155c1');
do $$ begin assert pg_temp.error_de('select app.fn_configurar_vigencia_labs(20)') like '42501:%'; end $$;

-- ── 8. La foto de la hoja nunca sustituye la captura ─────────────────────────────
do $$
declare b jsonb; r jsonb;
begin
  perform pg_temp.guardar('foto', pg_temp.ingresar('SoloFoto', '1550000003', '103', 1));
  -- Batería solo con un agregado (no requerido): la hoja se puede adjuntar…
  b := app.fn_capturar_bateria(pg_temp.k('foto'), now(), gen_random_uuid(), '{}', '[{"nombre": "PCR", "valor": "3"}]');
  r := app.fn_reservar_hoja_laboratorio((b ->> 'bateria_id')::uuid, 1000);
  assert r ->> 'adjunto_id' is not null;
  -- … pero no cierra el pendiente de laboratorios ni da vigencia ni completa el protocolo.
  assert pg_temp.abiertos(pg_temp.k('foto'), 'labs_prequirurgicos') = 1;
  assert app.vigencia_labs(pg_temp.e(pg_temp.k('foto'))) -> 'labs' = '{}'::jsonb;
  assert (pg_temp.e(pg_temp.k('foto'))).estado = 'recien_ingresado';
  assert app.semaforo_prequirurgico(pg_temp.e(pg_temp.k('foto'))) ->> 'color' = 'amarillo';
  -- Anulado el único valor, la batería ya no tiene valores: no admite otra hoja.
  perform app.fn_anular_laboratorio_personalizado(
    (select id from public.laboratorios_personalizados where bateria_id = (b ->> 'bateria_id')::uuid), 'Era de otro paciente');
  assert pg_temp.error_de(format($q$select app.fn_reservar_hoja_laboratorio(%L, 1000)$q$, b ->> 'bateria_id'))
         like '22023:%captura al menos un valor%';
  -- Una batería sin ningún valor no existe por función.
  assert pg_temp.error_de(format($q$select app.fn_capturar_bateria(%L, now(), gen_random_uuid(), '{}', '[]')$q$,
                                 pg_temp.k('foto'))) like '22023:%';
  perform pg_temp.guardar('bat_vacia', (b ->> 'bateria_id')::uuid);
end $$;
reset role;
-- Ni el dueño por otro camino: el disparador de adjuntos lo impide.
do $$
declare a public.archivos; e public.estancias := pg_temp.e(pg_temp.k('foto'));
begin
  a := app.insertar_archivo(e.servicio_id, 'documento', 'application/pdf', 1000, 'estancia', e.id, null);
  assert pg_temp.error_de(format($q$insert into public.adjuntos (unidad_id, servicio_id, estancia_id, paciente_id,
           archivo_id, tipo, titulo, fecha, paginas, bateria_id)
         values (%L, %L, %L, %L, %L, 'documento', 'Hoja de laboratorio', current_date, 1, %L)$q$,
         e.unidad_id, e.servicio_id, e.id, e.paciente_id, a.id, pg_temp.k('bat_vacia'))) like '22023:%';
end $$;

rollback;
