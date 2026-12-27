-- Pruebas del censo (0040–0043): configuración, pendientes de regla, semáforo y estado deducido,
-- laboratorios y sus alertas, valoraciones, pendientes encadenados, estados con regreso,
-- grave, salida del operado, tercer nivel, a cargo de otro servicio con
-- actualización diaria, cama única y cambio de cama, egreso y deshacer, médico por rol,
-- lectura del censo del día, y por cada tabla: propio sí, otro servicio no, quirófano solo
-- lectura, anónimo no. La concurrencia está en concurrencia_censo.sh.
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
set constraints public.datos_propios deferred;

create or replace function pg_temp.debe_fallar(consulta text, motivo text) returns void
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return;
  end;
  raise exception 'Debió fallar: %', motivo;
end $$;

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
create or replace function pg_temp.k(n text) returns uuid
language sql as $$ select id from k where nombre = n $$;
create or replace function pg_temp.guardar(n text, v uuid) returns uuid
language sql as $$
  insert into k values (n, v) on conflict (nombre) do update set id = excluded.id returning id
$$;
create or replace function pg_temp.ingresar(clave text, nss text, agregado text,
  via public.via_ingreso default 'urgencias', cama text default null, comorb text[] default '{}',
  detalle text default null) returns jsonb
language sql as $$
  select app.fn_ingresar_paciente(p_clave_idempotencia => clave::uuid, p_nombre_completo => 'Paciente ' || right(clave, 3),
    p_via_ingreso => via, p_nss => nss, p_agregado => agregado, p_diagnostico_cie10 => 'S72.0', p_diagnostico_texto => 'Fractura de prueba', p_lado => 'derecho',
    p_cama => cama, p_comorbilidades => comorb, p_via_ingreso_detalle => detalle, p_requiere_protocolo => true)
$$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.abiertos(n text) returns text[]
language sql as $$
  select coalesce(array_agg(tipo::text order by tipo::text), '{}') from public.pendientes
   where estancia_id = pg_temp.k(n) and estado = 'abierto'
     -- Los que nacen solos de 0151–0152 se prueban en 150_otro_servicio_programar.sql.
     and tipo not in ('programar_cirugia', 'anotar_cama')
$$;
create or replace function pg_temp.semaforo(n text) returns jsonb
language sql as $$ select app.semaforo_prequirurgico(pg_temp.est(n)) $$;
create or replace function pg_temp.claves(n text) returns text[]
language sql as $$
  select coalesce(array_agg(m ->> 'clave' order by o), '{}')
    from jsonb_array_elements(pg_temp.semaforo(n) -> 'motivos') with ordinality x (m, o)
$$;
create or replace function pg_temp.fila(n text) returns jsonb
language sql as $$
  select f from jsonb_array_elements(app.censo_del_dia() -> 'pacientes') f
   where f ->> 'estancia_id' = pg_temp.k(n)::text
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 20),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', null);
select app.sembrar_catalogos_servicio('00000000-0000-0000-0000-0000000000b1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 4) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Prueba A');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'medico_base', 'Dr. Prueba M' || n
    from generate_series(1, 2) n;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, orden_rol)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '9900000' || n, n
    from generate_series(1, 2) n;

-- d1 personal A (declara al residente) · d2 personal B · d4 quirófano A
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b2', 'personal') as b,
                                app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'quirofano') as q;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000000d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000000d2', null, null)).id;
select (app.canjear_enlace((select q from tok), '00000000-0000-0000-0000-0000000000d4', null, null)).id;
-- 0252: capturar exige persona declarada: el dispositivo de B eligió a su residente.
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente Prueba B');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R2');
update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000000c4'
 where id = '00000000-0000-0000-0000-0000000000d2';

-- 0251: app.fn_egresar ya no existe; se egresa por app.fn_egresar_censo (la de la app) y se
-- devuelve la fila, como hacía la vieja.
create or replace function pg_temp.egresar(estancia uuid, tipo public.tipo_egreso) returns public.estancias
language plpgsql as $egr$
declare r public.estancias;
begin
  perform app.fn_egresar_censo(estancia, tipo,
    case when tipo <> 'defuncion' then 'propios_medios'::public.medio_egreso end,
    p_pendientes => 'no_aplican');  -- 0593: ningún egreso deja pendientes sin decidir
  select * into r from public.estancias where id = estancia;
  return r;
end $egr$;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on k to anon, service_role;

-- ── Configuración del censo ────────────────────────────────────────────────────
do $$
declare c jsonb := app.config_censo('00000000-0000-0000-0000-0000000000b1');
begin
  assert (c ->> 'hb_baja')::numeric = 10 and (c ->> 'hb_transfusion')::numeric = 8, c::text;
  assert (c ->> 'tp_prolongado_seg')::numeric = 15 and (c ->> 'plaquetas_bajas')::numeric = 150000,
    'decisiones del 28-nov, no los umbrales viejos de F0';
  assert (c ->> 'glucosa_no_operable')::numeric = 190 and (c ->> 'edad_valoracion')::numeric = 45;
  assert (c ->> 'glucosa_normal_min')::numeric = 60 and (c ->> 'glucosa_normal_max')::numeric = 125, '0711';
  assert (c ->> 'cama_unica')::boolean and c ->> 'actualizacion_diaria' = 'aviso';
  assert app.config_censo('00000000-0000-0000-0000-0000000000ff') = app.censo_valores_de_fabrica(),
    'sin configuración: fábrica';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
-- banderas.censo sobrescribe lo de fábrica; un tipo equivocado se ignora. Desde 0254 nadie de la
-- app escribe banderas directo (cada opción tiene su función): se escribe como dueño.
update public.configuracion_servicio
   set banderas = banderas || '{"censo": {"glucosa_no_operable": 180, "hb_baja": "diez"}}'
 where servicio_id = '00000000-0000-0000-0000-0000000000b1';
do $$
declare c jsonb := app.config_censo('00000000-0000-0000-0000-0000000000b1');
begin
  assert (c ->> 'glucosa_no_operable')::numeric = 180 and (c ->> 'hb_baja')::numeric = 10, c::text;
end $$;
update public.configuracion_servicio set banderas = banderas - 'censo'
 where servicio_id = '00000000-0000-0000-0000-0000000000b1';
reset role;

-- ── Ingreso por cada vía y pendientes de regla ─────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000000c3');
do $$
declare r jsonb;
begin
  -- Adulto mayor por urgencias, cama 1: protocolo + valoraciones
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000a001', '1000000001', '1F1950OR', 'urgencias', '1');
  perform pg_temp.guardar('mayor', (r ->> 'estancia_id')::uuid);
  assert pg_temp.abiertos('mayor') = array['ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax', 'vpa', 'vpo'],
    pg_temp.abiertos('mayor')::text;
  assert (pg_temp.est('mayor')).estado = 'recien_ingresado';
  assert pg_temp.semaforo('mayor') ->> 'color' = 'amarillo';
  assert pg_temp.claves('mayor') = array['falta_hb', 'falta_tp', 'falta_plaquetas', 'falta_ecg', 'falta_rx_lesion', 'falta_rx_torax',
                                         'falta_vpo', 'falta_vpa'], pg_temp.claves('mayor')::text;
  assert (select count(*) from public.pendientes where estancia_id = pg_temp.k('mayor')
            and origen = 'regla' and creado_por is null) = 6, 'de regla, por el sistema';

  -- Joven sin comorbilidades por consulta externa, sin cama: protocolo y VPA (0598: la VPA, para
  -- todos; la VPO no).
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000a002', '1000000002', '1M2000OR', 'consulta_externa');
  perform pg_temp.guardar('joven', (r ->> 'estancia_id')::uuid);
  assert pg_temp.abiertos('joven') = array['ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax', 'vpa'], pg_temp.abiertos('joven')::text;
  assert (pg_temp.est('joven')).cama is null, 'en espera de cama';

  -- Joven con tiroides (comorbilidad) por urgencias: valoraciones y tomar TSH
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000a003', '1000000003', '2F2001ES', 'urgencias', '3',
                        array['tiroides', 'diabetes']);
  perform pg_temp.guardar('tiroides', (r ->> 'estancia_id')::uuid);
  assert pg_temp.abiertos('tiroides') = array['ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax', 'tomar_tsh', 'vpa', 'vpo'];
  assert pg_temp.claves('tiroides') @> array['falta_glucosa', 'falta_tsh'];

  -- De otro servicio: cama ajena, no choca con la cama 1 del servicio
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000a004', '1000000004', '1M1990OR', 'otro_servicio', '1',
                        '{}', 'Medicina interna');
  perform pg_temp.guardar('ajeno', (r ->> 'estancia_id')::uuid);
  assert r ->> 'resultado' = 'creada';
end $$;

-- Cama única: otro paciente a la cama 1 del servicio → rechazo claro (también en minúsculas/espacios)
do $$
declare err text;
begin
  err := pg_temp.error_de($q$select pg_temp.ingresar('00000000-0000-0000-0000-00000000a005', '1000000005',
    '1M1990OR', 'urgencias', ' 1 ')$q$);
  assert err like '23505:%cama 1 ya está ocupada%', err;
end $$;

-- Comorbilidad agregada después: aparecen las valoraciones que faltan. Desde 0250 la sesión no
-- escribe la tabla: se cambia como dueño (lo que se prueba es el disparador).
reset role;
update public.estancias set comorbilidades = array['hipertension'] where id = pg_temp.k('joven');
do $$
begin
  assert pg_temp.abiertos('joven') = array['ecg', 'labs_prequirurgicos', 'rx_lesion', 'rx_torax', 'vpa', 'vpo'],
    pg_temp.abiertos('joven')::text;
end $$;
update public.estancias set comorbilidades = '{}' where id = pg_temp.k('joven');
set local role authenticated;
-- (la VPO ya pedida no se borra sola; se cancela a mano. La VPA es de todos: se queda)
select app.fn_cancelar_pendiente(p.id, 'Sin comorbilidad: error de captura')
  from public.pendientes p where p.estancia_id = pg_temp.k('joven') and p.tipo = 'vpo';

-- ── Completar ingreso: joven con labs, protocolo y VPA apta → listo ────────────
do $$
declare r jsonb;
begin
  r := app.fn_completar_ingreso(pg_temp.k('joven'), p_labs_tomados_en => now(), p_hb => 13.5, p_tp_seg => 12, p_plaquetas => 230000,
                                p_protocolo => array['ecg', 'rx_lesion', 'rx_torax']);
  -- 0598: sin la VPA no queda listo.
  assert r ->> 'estado' = 'recien_ingresado' and pg_temp.claves('joven') = array['falta_vpa'], r::text;
  assert pg_temp.abiertos('joven') = array['vpa'], 'labs prequirúrgicos cerrados al tener Hb, TP y plaquetas';
  perform app.fn_capturar_valoracion(pg_temp.k('joven'), 'vpa', 'apto');
  assert (pg_temp.est('joven')).estado = 'listo_para_programar' and pg_temp.semaforo('joven') ->> 'color' = 'verde';
  assert pg_temp.abiertos('joven') = '{}';
  assert (pg_temp.est('joven')).hb_ultima = 13.5;
  -- Repetir no duplica
  r := app.fn_completar_ingreso(pg_temp.k('joven'), p_labs_tomados_en => now(), p_hb => 13.5, p_tp_seg => 12, p_plaquetas => 230000);
  assert (select count(*) from public.laboratorios where estancia_id = pg_temp.k('joven')) = 1;
  assert pg_temp.error_de(format($q$select app.fn_completar_ingreso(%L, p_protocolo => array['tac'])$q$,
    pg_temp.k('joven'))) like '22023:%';
end $$;

-- ── Laboratorios: cortes, anulación y estado deducido ──────────────────────────
do $$
declare r jsonb; l uuid;
begin
  r := app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_hb => 9.4);
  l := (r ->> 'laboratorio_id')::uuid;
  assert r ->> 'contexto' = 'prequirurgico' and r -> 'alertas' = '[]'::jsonb, 'Hb baja prequirúrgica: solo rojo';
  -- 0960 (Ángel, 11 dic): «programar con menos de 10 de hemoglobina, esa es la regla»: detiene.
  assert (pg_temp.est('joven')).estado = 'recien_ingresado', 'Hb < 10: detiene (0960)';
  assert pg_temp.claves('joven') = array['hb_baja'];
  assert pg_temp.semaforo('joven') ->> 'color' = 'rojo';
  perform app.fn_anular_laboratorio(l, 'Era de otro paciente');
  assert (pg_temp.est('joven')).estado = 'listo_para_programar' and (pg_temp.est('joven')).hb_ultima = 13.5,
    'al anular vuelve el valor anterior';
  assert pg_temp.error_de(format('update public.laboratorios set hb = 1 where id = %L', l)) like '42501:%',
    'la app no edita laboratorios';
  -- TP > 15 y plaquetas < 150,000: amarillo; TP bajo no es problema
  perform app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_tp_seg => 15.5, p_plaquetas => 149999);
  assert pg_temp.claves('joven') = array['tp_prolongado', 'plaquetas_bajas'], pg_temp.claves('joven')::text;
  perform app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_tp_seg => 9, p_plaquetas => 150000);
  assert pg_temp.semaforo('joven') ->> 'color' = 'verde';
  -- Glucosa > 200: no operable
  perform app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_glucosa => 201);
  assert pg_temp.semaforo('joven') ->> 'color' = 'rojo' and pg_temp.claves('joven') = array['glucosa_alta'];
  -- 0960 (Ángel, 11 dic): la glucosa no operable saca del «listo»; la corregida lo regresa solo.
  assert (pg_temp.est('joven')).estado = 'recien_ingresado', 'glucosa no operable: detiene (0960)';
  perform app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_glucosa => 110);
  assert (pg_temp.est('joven')).estado = 'listo_para_programar';
  -- Sin valores, fecha futura
  assert pg_temp.error_de(format('select app.fn_capturar_laboratorios(%L)', pg_temp.k('joven'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_capturar_laboratorios(%L, p_hb => 12, p_tomado_en => now() + interval '1 day')$q$,
    pg_temp.k('joven'))) like '22023:%futura%';
  -- Idempotencia por clave
  r := app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_hb => 12.1, p_clave_idempotencia => '00000000-0000-0000-0000-00000000c0c0');
  assert (app.fn_capturar_laboratorios(pg_temp.k('joven'), p_tomado_en => now(), p_hb => 12.1,
            p_clave_idempotencia => '00000000-0000-0000-0000-00000000c0c0') ->> 'repetido')::boolean;
end $$;

-- ── Valoraciones VPO / VPA ─────────────────────────────────────────────────────
do $$
declare v public.valoraciones;
begin
  perform app.fn_completar_ingreso(pg_temp.k('mayor'), p_labs_tomados_en => now(), p_hb => 12, p_tp_seg => 13, p_plaquetas => 250000,
                                   p_protocolo => array['ecg', 'rx_lesion', 'rx_torax']);
  assert pg_temp.claves('mayor') = array['falta_vpo', 'falta_vpa'];
  perform app.fn_capturar_valoracion(pg_temp.k('mayor'), 'vpo', 'apto', p_riesgo => 'Goldman II');
  v := app.fn_capturar_valoracion(pg_temp.k('mayor'), 'vpa', 'apto_con_recomendaciones', p_riesgo => 'ASA III',
                                  p_nota => 'Medias compresivas');
  assert (pg_temp.est('mayor')).estado = 'listo_para_programar', 'con recomendaciones cuenta como valorada';
  assert pg_temp.abiertos('mayor') = '{}';
  -- No apto: rojo
  v := app.fn_capturar_valoracion(pg_temp.k('mayor'), 'vpa', 'no_apto');
  assert pg_temp.claves('mayor') = array['vpa_no_apto'] and (pg_temp.est('mayor')).estado = 'recien_ingresado';
  -- Anular el no apto: vale la de recomendaciones anterior
  perform app.fn_anular_valoracion(v.id, 'Capturada en el paciente equivocado');
  assert (pg_temp.est('mayor')).estado = 'listo_para_programar';
  assert pg_temp.error_de(format($q$select app.fn_capturar_valoracion(%L, 'vpo', 'apto', p_fecha => app.fecha_merida(now()) + 3)$q$,
    pg_temp.k('mayor'))) like '22023:%futura%';
end $$;
-- Anular la única VPO vigente reabre su pendiente
do $$
begin
  perform app.fn_anular_valoracion(v.id, 'Duplicada')
    from public.valoraciones v where v.estancia_id = pg_temp.k('mayor') and v.tipo = 'vpo';
  assert pg_temp.abiertos('mayor') = array['vpo'] and pg_temp.claves('mayor') = array['falta_vpo'];
  perform app.fn_capturar_valoracion(pg_temp.k('mayor'), 'vpo', 'apto');
  assert (pg_temp.est('mayor')).estado = 'listo_para_programar';
end $$;

-- ── Grave (los impedimentos quedaron obsoletos en 0074) ────────────────────────
do $$
declare e public.estancias;
begin
  assert pg_temp.error_de(format('select app.fn_marcar_grave(%L, true)', pg_temp.k('mayor'))) like '22023:%motivo%';
  e := app.fn_marcar_grave(pg_temp.k('mayor'), true, 'Choque hipovolémico');
  assert e.grave and e.estado = 'recien_ingresado' and pg_temp.claves('mayor') = array['grave'], 'grave: nunca verde';
  e := app.fn_marcar_grave(pg_temp.k('mayor'), false);
  assert not e.grave and e.grave_motivo is null and e.estado = 'listo_para_programar';
  -- TCE o derrame pleural son motivos de gravedad (texto libre con sugerencias), no casillas
  e := app.fn_marcar_grave(pg_temp.k('mayor'), true, 'Traumatismo craneoencefálico');
  assert pg_temp.claves('mayor') = array['grave'] and 'Traumatismo craneoencefálico' = any (app.motivos_grave());
  e := app.fn_marcar_grave(pg_temp.k('mayor'), false);
  assert e.estado = 'listo_para_programar';
  assert pg_temp.error_de(format($q$select app.fn_marcar_impedimentos(%L, array['tce_sin_resolver'])$q$, pg_temp.k('mayor')))
    like '22023:%Ya no se usa%', 'impedimentos obsoletos';
end $$;

-- ── Pendientes: rápidos, idempotentes, encadenados ─────────────────────────────
do $$
declare p public.pendientes; p2 public.pendientes; r jsonb;
begin
  p := app.fn_crear_pendiente(pg_temp.k('mayor'), 'curacion');
  p2 := app.fn_crear_pendiente(pg_temp.k('mayor'), 'curacion');
  assert p.id = p2.id and p.creado_por = '00000000-0000-0000-0000-0000000000c3', 'doble toque: el mismo';
  p := app.fn_crear_pendiente(pg_temp.k('mayor'), 'otro', 'Ecocardiograma (lo pidió interna)');
  p2 := app.fn_crear_pendiente(pg_temp.k('mayor'), 'otro', ' ecocardiograma (lo pidió interna) ');
  assert p.id = p2.id, 'texto libre igual: el mismo';
  assert (app.fn_crear_pendiente(pg_temp.k('mayor'), 'otro', 'Cardiología')).id <> p.id;
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'otro')$q$, pg_temp.k('mayor'))) like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'labs_tomados')$q$, pg_temp.k('mayor')))
    like '22023:%propia operación%';
  -- Ciclo (0401): «Hecho» en el primer tiempo de actualizar labs = ya se pidió; el MISMO pendiente
  -- pasa a «recabar» (antes abría «¿ya se tomaron?»).
  p := app.fn_crear_pendiente(pg_temp.k('mayor'), 'actualizar_labs');
  r := app.fn_resolver_pendiente(p.id);
  assert r #>> '{pendiente,estado}' = 'abierto' and (r ->> 'avanzo')::boolean, r::text;
  assert r #>> '{siguiente,id}' = p.id::text and r #>> '{solicitud,modo}' = 'sin_imprimir', r::text;
  assert not ('labs_tomados' = any (pg_temp.abiertos('mayor'))), 'ya no nace «¿ya se tomaron?»';
  -- Repetir en «recabar» lo cierra (el resultado llegó por otro lado)… pero lo normal es capturar.
  -- Capturar resultados cierra el pendiente en «recabar».
  perform app.fn_capturar_laboratorios(pg_temp.k('mayor'), p_tomado_en => now(), p_hb => 12.2);
  assert not ('actualizar_labs' = any (pg_temp.abiertos('mayor'))), 'el ciclo se cierra con los resultados';
  -- Cancelar y no reabrir
  p := app.fn_crear_pendiente(pg_temp.k('mayor'), 'donadores');
  p := app.fn_cancelar_pendiente(p.id, 'Ya no se requiere');
  assert p.estado = 'cancelado' and p.cierre_nota = 'Ya no se requiere';
  assert (app.fn_resolver_pendiente(p.id) #>> '{pendiente,estado}') = 'cancelado', 'cerrado no se reabre';
  assert pg_temp.error_de(format($q$update public.pendientes set estado = 'abierto' where id = %L$q$, p.id))
    like '42501:%', 'la app no edita pendientes';
end $$;
reset role;
select pg_temp.debe_fallar(format($q$update public.pendientes set estado = 'abierto', cerrado_en = null,
  cierre_nota = null where id = %L$q$, (select id from public.pendientes where tipo = 'donadores' and servicio_id = '00000000-0000-0000-0000-0000000000b1')),
  'ni el dueño reabre un pendiente cerrado');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');

-- ── Estados: cualquier regreso, con historial; validaciones ────────────────────
do $$
declare e public.estancias; v integer;
begin
  e := app.fn_cambiar_estado(pg_temp.k('mayor'), 'en_evolucion', 'Fiebre');
  assert e.estado = 'en_evolucion' and e.estado_manual and e.estado_motivo = 'Fiebre';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'alta_demorada')$q$, pg_temp.k('mayor')))
    like '22023:%causa%';
  e := app.fn_cambiar_estado(pg_temp.k('mayor'), 'alta_demorada', 'Sin ambulancia');
  assert e.estado = 'alta_demorada' and e.estado_motivo = 'Sin ambulancia';
  -- Regresar al flujo prequirúrgico: el sistema decide (está verde → listo)
  e := app.fn_cambiar_estado(pg_temp.k('mayor'), 'recien_ingresado');
  assert e.estado = 'listo_para_programar' and not e.estado_manual and e.estado_motivo is null, e.estado::text;
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'programado')$q$, pg_temp.k('mayor')))
    like '22023:%calendario%';
  -- 0422: «listo para alta» ya no se fija a mano (nace de «Ya puede irse» o de la salida).
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'listo_para_alta')$q$, pg_temp.k('mayor')))
    like 'P0001:%ya no se cambia a mano%';
  -- Concurrencia optimista
  v := e.version;
  perform app.fn_cambiar_estado(pg_temp.k('mayor'), 'en_evolucion', 'Vigilancia', p_version => v);
  assert pg_temp.error_de(format($q$select app.fn_cambiar_estado(%L, 'en_evolucion', p_version => %s)$q$,
    pg_temp.k('mayor'), v)) like 'PT409:%';
  e := app.fn_cambiar_estado(pg_temp.k('mayor'), 'recien_ingresado');
  assert e.estado = 'listo_para_programar';
end $$;
reset role;
do $$
begin
  assert (select array_agg(estado::text order by secuencia) from public.estancia_estados
           where estancia_id = pg_temp.k('mayor'))
       @> array['en_evolucion', 'alta_demorada', 'listo_para_programar'], 'historial con los regresos';
  assert (select count(*) from auditoria.cambios where tabla = 'public.estancias'
            and registro_id = pg_temp.k('mayor') and campos @> array['estado'] and ambito = 'personal'
            and personal_declarado_id = '00000000-0000-0000-0000-0000000000c3') >= 4, 'regresos auditados con su autor';
end $$;

-- ── Salida del operado y Hb posquirúrgica ──────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_salida_operado(%L, 'prealta')$q$, pg_temp.k('tiroides')))
    like 'P0001:%cirugía realizada%';
end $$;
reset role;
-- Cirugía realizada (la cierra el equipo B; aquí como superusuario): sangró 300 ml, salió hace 2 h
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             procedimiento_planeado_texto, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-00000000cc01', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
       'Osteosíntesis de cadera', now() - interval '4 hours', now() - interval '2 hours', 300
  from public.estancias e where e.id = pg_temp.k('tiroides');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb; n integer;
begin
  r := app.fn_salida_operado(pg_temp.k('tiroides'), 'prealta');
  assert r ->> 'estado' = 'prealta' and (r ->> 'sugerir_hb')::boolean, r::text;
  assert (r ->> 'prealta_hasta')::timestamptz = now() + interval '22 hours', '24 h desde la salida de quirófano';
  -- Hb posquirúrgica < 10: rojo y un solo aviso
  r := app.fn_capturar_laboratorios(pg_temp.k('tiroides'), p_hb => 9.5, p_tomado_en => now() - interval '30 minutes');
  assert r ->> 'contexto' = 'posquirurgico' and r ->> 'cirugia_id' = '00000000-0000-0000-0000-00000000cc01';
  assert r -> 'alertas' = '[{"clave": "hb_posquirurgica_baja", "nueva": true}]'::jsonb, r::text;
  r := app.fn_capturar_laboratorios(pg_temp.k('tiroides'), p_hb => 9.1, p_tomado_en => now() - interval '20 minutes');
  assert r -> 'alertas' = '[{"clave": "hb_posquirurgica_baja", "nueva": false}]'::jsonb, 'una sola vez';
  -- < 8: valorar transfusión (urgente), cada toma así
  r := app.fn_capturar_laboratorios(pg_temp.k('tiroides'), p_hb => 7.6, p_tomado_en => now() - interval '10 minutes');
  assert r -> 'alertas' @> '[{"clave": "valorar_transfusion", "nueva": true}]'::jsonb, r::text;
  r := app.fn_capturar_laboratorios(pg_temp.k('tiroides'), p_tomado_en => now(), p_hb => 7.4);
  assert r -> 'alertas' @> '[{"clave": "valorar_transfusion", "nueva": true}]'::jsonb;
  assert (select count(*) from public.notificaciones) = 0, 'el residente no ve avisos ajenos (van al tratante)';
  -- Salida alta: listo para alta de inmediato
  r := app.fn_salida_operado(pg_temp.k('tiroides'), 'alta');
  assert r ->> 'estado' = 'listo_para_alta' and not (r ->> 'sugerir_hb')::boolean, 'ya tiene Hb posterior';
  r := app.fn_salida_operado(pg_temp.k('tiroides'), 'en_evolucion', 'Dehiscencia');
  assert r ->> 'estado' = 'en_evolucion' and (pg_temp.est('tiroides')).estado_motivo = 'Dehiscencia';
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.notificaciones where tipo = 'hb_posquirurgica_baja' and servicio_id = '00000000-0000-0000-0000-0000000000b1') = 1;
  assert (select count(*) from public.notificaciones where tipo = 'valorar_transfusion' and severidad = 'urgente'
            and servicio_id = '00000000-0000-0000-0000-0000000000b1') = 4;
  -- 0961 (Ángel, 11 dic): «Valorar transfusión» al tratante y al jefe (destinatario nulo), uno por laboratorio.
  assert (select count(*) filter (where destinatario_id = (pg_temp.est('tiroides')).medico_tratante_id) = 2
                 and count(*) filter (where destinatario_id is null) = 2
            from public.notificaciones
           where tipo = 'valorar_transfusion' and servicio_id = '00000000-0000-0000-0000-0000000000b1'),
    'al médico tratante y al jefe';
  assert (select bool_and(destinatario_id = (pg_temp.est('tiroides')).medico_tratante_id) from public.notificaciones
           where servicio_id = '00000000-0000-0000-0000-0000000000b1' and tipo <> 'valorar_transfusion'),
    'al médico tratante';
  assert (select count(*) from public.salidas_operado where estancia_id = pg_temp.k('tiroides')) = 3;
end $$;

-- ── Envío a tercer nivel ───────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare e public.estancias;
begin
  e := app.fn_envio_tercer_nivel(pg_temp.k('joven'), true, now() + interval '1 day', 'F-001');
  assert e.envio_tercer_nivel and e.envio_tercer_nivel_folio = 'F-001';
  e := app.fn_envio_tercer_nivel(pg_temp.k('joven'), true, p_folio => 'F-002');
  assert (select datos ->> 'folio' from public.pendientes where estancia_id = e.id and tipo = 'envio_tercer_nivel'
            and estado = 'abierto') = 'F-002', 'un solo pendiente, con los datos al día';
  e := app.fn_envio_tercer_nivel(pg_temp.k('joven'), false);
  assert not e.envio_tercer_nivel and e.envio_tercer_nivel_folio is null;
  assert not ('envio_tercer_nivel' = any (pg_temp.abiertos('joven')));
end $$;

-- ── A cargo de otro servicio (manejo conjunto, 0556) y actualización diaria ─────
do $$
declare r jsonb; a public.pendiente_actualizaciones; f jsonb;
begin
  assert pg_temp.error_de(format($q$select app.fn_a_cargo_otro_servicio(%L, '  ')$q$, pg_temp.k('mayor')))
    like '22023:%';
  r := app.fn_a_cargo_otro_servicio(pg_temp.k('mayor'), 'Tromboembolia pulmonar', 'Medicina interna');
  assert r ->> 'estado' = 'en_evolucion' and r #>> '{manejo_conjunto,servicio}' = 'Medicina interna', r::text;
  assert (pg_temp.est('mayor')).estado_motivo = 'Manejo conjunto con Medicina interna: Tromboembolia pulmonar';
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('mayor')
                      and tipo = 'a_cargo_otro_servicio'), 'ya no es un pendiente';
  f := pg_temp.fila('mayor');
  assert f #>> '{manejo_conjunto,servicio}' = 'Medicina interna', f::text;
  assert f -> 'actualizacion' = 'null'::jsonb or not (f #>> '{actualizacion,hoy}')::boolean, 'falta la de hoy';
  a := jsonb_populate_record(null::public.pendiente_actualizaciones, app.fn_actualizacion_diaria(pg_temp.k('mayor'),
         'sigue_igual', 'Anticoagulado, estable', '00000000-0000-0000-0000-00000000add1') -> 'actualizacion');
  assert (app.fn_actualizacion_diaria(pg_temp.k('mayor'), 'sigue_igual', 'Anticoagulado, estable',
            '00000000-0000-0000-0000-00000000add1') #>> '{actualizacion,id}') = a.id::text;
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'mejoro', 'Otra vez', '00000000-0000-0000-0000-00000000add1')$q$,
                                 pg_temp.k('mayor'))) like 'PT409:%', 'la misma clave con otra cosa no dice «ya estaba» (1442)';
  f := pg_temp.fila('mayor');
  assert (f #>> '{actualizacion,hoy}')::boolean
     and f #>> '{actualizacion,texto}' = 'Anticoagulado, estable', f::text;
  assert pg_temp.error_de(format($q$select app.fn_actualizacion_diaria(%L, 'sigue_igual')$q$, pg_temp.k('joven')))
    like 'P0001:%', 'ni en evolución ni en manejo conjunto';
  assert pg_temp.error_de(format($q$update public.pendiente_actualizaciones set texto = 'x' where id = %L$q$, a.id))
    like '42501:%';
end $$;

-- ── Cambio de cama ─────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  -- joven (sin cama) → 7; mayor está en 1
  r := app.fn_cambiar_cama(pg_temp.k('joven'), '7');
  assert r ->> 'cama' = '7';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama(%L, '1')$q$, pg_temp.k('joven')))
    like '23505:%ocupada%', 'cama ocupada';
  r := app.fn_cambiar_cama(pg_temp.k('joven'), '1', true);
  assert r ->> 'intercambiada_con' = pg_temp.k('mayor')::text and r ->> 'cama_de_la_otra' = '7', r::text;
  assert (pg_temp.est('joven')).cama = '1' and (pg_temp.est('mayor')).cama = '7', 'intercambio';
  r := app.fn_cambiar_cama(pg_temp.k('joven'), '  ');
  assert r ->> 'cama' is null, 'en espera de asignación';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama(%L, '9', p_version => 1)$q$, pg_temp.k('joven')))
    like 'PT409:%';
end $$;

-- ── Médico tratante por rol para quien quedó sin médico ────────────────────────
do $$
declare e public.estancias; antes uuid;
begin
  e := pg_temp.est('joven');
  assert e.medico_tratante_id is null, 'consulta externa sin médico indicado';
  e := app.fn_asignar_tratante_rol(e.id);
  assert e.medico_tratante_id is not null;
  antes := e.medico_tratante_id;
  assert (app.fn_asignar_tratante_rol(e.id)).medico_tratante_id = antes, 'idempotente';
end $$;

-- ── Egreso y deshacer hasta el siguiente corte; la cama ya ocupada queda en espera ──
do $$
declare e public.estancias; r jsonb; f jsonb;
begin
  -- mayor (cama 7) egresa; entra otro paciente a la 7; deshacer devuelve a mayor sin cama
  e := pg_temp.egresar(pg_temp.k('mayor'), 'alta');
  assert (select count(*) from jsonb_array_elements(app.censo_del_dia() -> 'egresos_del_dia') x
           where x ->> 'estancia_id' = e.id::text) = 1;
  r := pg_temp.ingresar('00000000-0000-0000-0000-00000000a006', '1000000006', '1M1985OR', 'urgencias', '7');
  perform pg_temp.guardar('nuevo7', (r ->> 'estancia_id')::uuid);
  e := app.fn_deshacer_egreso(pg_temp.k('mayor'));
  assert e.egreso_en is null and e.cama is null, 'vuelve en espera de cama';
  assert (pg_temp.est('nuevo7')).cama = '7';
  -- Operar sobre una egresada
  e := pg_temp.egresar(pg_temp.k('nuevo7'), 'defuncion');
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion')$q$, pg_temp.k('nuevo7')))
    like 'P0001:%egresó%';
end $$;

-- ── Censo del día ──────────────────────────────────────────────────────────────
reset role;
-- Cirugía realizada en la bitácora previa (para "Cirugías realizadas")
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                             procedimiento_planeado_texto, fue_la_planeada, entrada_quirofano, salida_quirofano, sangrado_ml)
select '00000000-0000-0000-0000-00000000cc02', e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
       'Clavo centromedular', true,
       ((((now() at time zone 'America/Merida') - interval '7 hours')::date + time '07:00') at time zone 'America/Merida')
         - interval '5 hours',
       ((((now() at time zone 'America/Merida') - interval '7 hours')::date + time '07:00') at time zone 'America/Merida')
         - interval '3 hours', 150
  from public.estancias e where e.id = pg_temp.k('joven');
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
declare c jsonb := app.censo_del_dia(); f jsonb; n integer;
begin
  assert c ?& array['fecha_bitacora', 'desde', 'hasta', 'config', 'ocupacion', 'contadores_base', 'pacientes',
                    'egresos_del_dia', 'cirugias_dia_previo'], c::text;
  assert (c ->> 'desde')::timestamptz <= now() and (c ->> 'hasta')::timestamptz > now();
  assert ((c ->> 'desde')::timestamptz at time zone 'America/Merida')::time = time '07:00', 'corte a las 07:00 de Mérida';
  select count(*) into n from public.estancias where servicio_id = '00000000-0000-0000-0000-0000000000b1' and egreso_en is null;
  assert jsonb_array_length(c -> 'pacientes') = n, 'una fila por estancia activa';
  -- «Ingresos», como «Cirugías», cuenta el día de guardia anterior (0580): los sembrados ahora
  -- son de la guardia en curso y no suman.
  select count(*) into n from public.estancias e
   where e.servicio_id = '00000000-0000-0000-0000-0000000000b1' and e.invalidada_en is null
     and e.ingreso_en >= (c ->> 'desde')::timestamptz - interval '24 hours'
     and e.ingreso_en < (c ->> 'desde')::timestamptz;
  assert (c #>> '{contadores_base,ingresos}')::int = n and (c #>> '{contadores_base,egresos}')::int = 1,
    c -> 'contadores_base';
  assert c ->> 'zona_horaria' = 'America/Merida', 'la zona de la unidad para la marca «Recién ingresado»';
  -- Las de la bitácora previa (cc01 cae en ella o en la actual según la hora en que se corre).
  select count(*) into n from public.cirugias x
   where x.servicio_id = '00000000-0000-0000-0000-0000000000b1' and x.estado = 'realizada'
     and x.entrada_quirofano >= (c ->> 'desde')::timestamptz - interval '24 hours'
     and x.entrada_quirofano < (c ->> 'desde')::timestamptz;
  assert n >= 1 and (c #>> '{contadores_base,cirugias_realizadas}')::int = n;
  assert jsonb_array_length(c -> 'cirugias_dia_previo') = n
     and exists (select from jsonb_array_elements(c -> 'cirugias_dia_previo') x
                  where x ->> 'planeada' = 'Clavo centromedular'), c -> 'cirugias_dia_previo';
  assert (c #>> '{ocupacion,en_cama_ajena}')::int = 1 and (c #>> '{ocupacion,camas_censables}')::int = 20,
    'la cama de otro servicio no suma a la ocupación';
  f := pg_temp.fila('tiroides');
  assert f #>> '{paciente,nss}' = '1000000003' and f #>> '{paciente,nss_completo}' = app.nss_completo('1000000003');
  assert f #>> '{labs,hb,valor}' = '7.4' and f #>> '{hb_posquirurgica,valor}' = '7.4';
  assert f #>> '{cirugia,id}' = '00000000-0000-0000-0000-00000000cc01' and f #>> '{cirugia,salida,salida}' = 'en_evolucion';
  assert f #>> '{meta_tiempo,nombre}' = 'Fractura de cadera', 'reloj de cadera por diagnóstico S72.0';
  assert f #>> '{semaforo,color}' in ('amarillo', 'rojo') and jsonb_typeof(f -> 'pendientes') = 'array';
  assert f #>> '{medico_tratante,nombre}' like 'Dr. Prueba M%';
  f := pg_temp.fila('mayor');
  assert f -> 'cama' = 'null'::jsonb and (f ->> 'horas_alta_demorada')::numeric >= 0;
end $$;

-- ── Cada perfil ────────────────────────────────────────────────────────────────
-- Quirófano: lee el censo (sin pendientes) y no captura
select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
do $$
declare c jsonb := app.censo_del_dia();
begin
  assert jsonb_array_length(c -> 'pacientes') > 0, 'quirófano ve el censo';
  assert (select bool_and(jsonb_array_length(f -> 'pendientes') = 0) from jsonb_array_elements(c -> 'pacientes') f),
    'quirófano no ve pendientes';
  assert (select count(*) from public.laboratorios) > 0 and (select count(*) from public.valoraciones) > 0;
  assert (select count(*) from public.pendientes) = 0 and (select count(*) from public.pendiente_actualizaciones) = 0;
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion')$q$, pg_temp.k('joven')))
    like '42501:%', 'quirófano no captura';
end $$;
-- Otro servicio: nada de A
select pg_temp.como('00000000-0000-0000-0000-0000000000d2');
do $$
declare c jsonb := app.censo_del_dia();
begin
  assert jsonb_array_length(c -> 'pacientes') = 0 and jsonb_array_length(c -> 'egresos_del_dia') = 0
     and jsonb_array_length(c -> 'cirugias_dia_previo') = 0, 'otro servicio no ve el censo de A';
  assert (select count(*) from public.laboratorios) + (select count(*) from public.valoraciones)
       + (select count(*) from public.pendientes) + (select count(*) from public.pendiente_actualizaciones)
       + (select count(*) from public.salidas_operado) = 0;
  assert pg_temp.error_de(format($q$select app.fn_capturar_laboratorios(%L, p_tomado_en => now(), p_hb => 12)$q$, pg_temp.k('joven')))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_resolver_pendiente(%L)$q$,
    (select id from k where nombre = 'joven'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_cambiar_cama(%L, '3')$q$, pg_temp.k('joven'))) like 'P0002:%';
  -- Su propio servicio: la cama 1 de B no choca con la cama 1 de A
  assert app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => '00000000-0000-0000-0000-00000000b001',
    p_nombre_completo => 'Paciente B', p_via_ingreso => 'urgencias', p_nss => '2000000001',
    p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba', p_cama => '1') ->> 'resultado' = 'creada';
end $$;
-- Jefe de B: tampoco
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from public.laboratorios) = 0;
  assert pg_temp.error_de(format($q$select app.fn_marcar_grave(%L, true, 'x')$q$, pg_temp.k('joven'))) like 'P0002:%';
end $$;
-- Jefe de A: todo lo suyo
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select count(*) from public.pendientes) > 0 and (select count(*) from public.salidas_operado) = 3;
  assert (select count(*) from public.notificaciones where tipo = 'valorar_transfusion') = 4, 'el jefe ve los avisos';
  assert (app.fn_crear_pendiente(pg_temp.k('joven'), 'curacion')).creado_por = '00000000-0000-0000-0000-0000000000c1',
    'el jefe captura a su nombre';
end $$;
-- Sin sesión
select pg_temp.como(null);
do $$
begin
  assert jsonb_array_length(app.censo_del_dia() -> 'pacientes') = 0;
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'curacion')$q$, pg_temp.k('joven'))) like '42501:%';
end $$;
-- Escritura directa: nadie
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select pg_temp.debe_fallar(format($q$insert into public.laboratorios (unidad_id, servicio_id, estancia_id, tomado_en,
  contexto, hb) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', %L, now(),
  'control', 10)$q$, pg_temp.k('joven')), 'insert directo de laboratorio');
select pg_temp.debe_fallar(format($q$insert into public.pendientes (unidad_id, servicio_id, estancia_id, tipo, origen)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', %L, 'curacion', 'manual')$q$,
  pg_temp.k('joven')), 'insert directo de pendiente');
select pg_temp.debe_fallar($q$delete from public.pendientes$q$, 'nadie borra');
select pg_temp.debe_fallar($q$delete from public.laboratorios$q$, 'nadie borra');
reset role;
set local role anon;
select pg_temp.debe_fallar($q$select app.censo_del_dia()$q$, 'anon no lee el censo');
select pg_temp.debe_fallar($q$select count(*) from public.laboratorios$q$, 'anon');
select pg_temp.debe_fallar($q$select count(*) from public.pendientes$q$, 'anon');
select pg_temp.debe_fallar(format($q$select app.fn_capturar_laboratorios(%L, p_tomado_en => now(), p_hb => 1)$q$, pg_temp.k('joven')), 'anon');
reset role;

-- ── Prealta → listo para alta (tarea existente) con lo nuevo ───────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
select app.fn_salida_operado(pg_temp.k('tiroides'), 'prealta');
reset role;
set local session_replication_role = replica;
update public.estancias set prealta_hasta = now() - interval '1 minute' where id = pg_temp.k('tiroides');
set local session_replication_role = origin;
set local role service_role;
select pg_temp.como(null);
do $$
begin
  assert app.avanzar_prealtas() = 1;
end $$;
reset role;
do $$
begin
  assert (pg_temp.est('tiroides')).estado = 'listo_para_alta';
end $$;

-- ── Auditoría ──────────────────────────────────────────────────────────────────
do $$
begin
  assert exists (select from auditoria.cambios where tabla = 'public.laboratorios' and operacion = 'I'
                    and ambito = 'personal' and personal_declarado_id = '00000000-0000-0000-0000-0000000000c3');
  assert exists (select from auditoria.cambios where tabla = 'public.laboratorios' and operacion = 'U'
                    and campos = array['anulado_en', 'anulado_motivo']), 'la anulación queda';
  assert exists (select from auditoria.cambios where tabla = 'public.pendientes' and operacion = 'U'
                    and campos @> array['estado']);
  assert exists (select from auditoria.cambios where tabla = 'public.valoraciones');
  assert exists (select from auditoria.cambios where tabla = 'public.pendiente_actualizaciones');
  assert exists (select from auditoria.cambios where tabla = 'public.salidas_operado');
  assert not exists (select from auditoria.cambios where tabla in ('public.laboratorios', 'public.pendientes')
                       and (despues ? 'version' or antes ? 'version'));
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b1') is null, 'cadena A íntegra';
  assert auditoria.verificar_cadena('00000000-0000-0000-0000-0000000000b2') is null, 'cadena B íntegra';
end $$;

rollback;
