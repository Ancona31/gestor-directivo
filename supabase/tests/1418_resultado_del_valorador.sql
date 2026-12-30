-- Pedido 98 (Ángel, 26 dic: «Sí, propuesta 3»): lo que pide quien valora y el laboratorio escrito a mano se guardan
-- como laboratorio y detienen igual que uno capturado en Laboratorios. Dos hospitales, cada uno con su corte de
-- glucosa. La concurrencia, en *_resultado_del_valorador.sh. Sin hora fija. Todo inventado.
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
create or replace function pg_temp.ingresar(nombre text, nss text, tratante uuid) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1960OR', p_diagnostico_texto => 'Fractura de prueba',
    p_ingreso_en => now() - interval '1 day', p_comorbilidades => '{}', p_sin_alergias_conocidas => true,
    p_anticoagulante => false, p_requiere_protocolo => true, p_medico_tratante_id => tratante) ->> 'estancia_id')::uuid
$$;
-- Cada toma, un minuto después de la anterior (la vigente es la más reciente), siempre en el pasado.
create temp sequence toma;
grant usage on sequence toma to authenticated;
create or replace function pg_temp.lab(est uuid, hb numeric default null, glu numeric default null) returns void
language sql as $$
  select app.fn_capturar_laboratorios(est, hb, null, null, glu, null,
                                      now() - interval '6 hours' + make_interval(mins => nextval('toma')::int),
                                      'prequirurgico', null, gen_random_uuid())
$$;
-- Protocolo completo y normal (Hb 13).
create or replace function pg_temp.completar(est uuid) returns void
language plpgsql as $$
begin
  perform app.fn_capturar_laboratorios(est, 13, 12, 250000, 100, null, now() - interval '7 hours', 'prequirurgico', null,
                                       gen_random_uuid());
  perform app.fn_resolver_pendiente(p.id, 'Ya está') from public.pendientes p
   where p.estancia_id = est and p.estado = 'abierto' and p.tipo in ('ecg', 'rx_torax', 'rx_lesion');
  perform app.fn_capturar_valoracion(est, 'vpa', 'apto', app.fecha_merida(now()), null, null, gen_random_uuid(), null);
end $$;
create or replace function pg_temp.est(n text) returns public.estancias
language sql as $$ select * from public.estancias where id = pg_temp.k(n) $$;
create or replace function pg_temp.juicio(n text) returns jsonb
language sql as $$ select app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) from public.estancias e where e.id = pg_temp.k(n) $$;
create or replace function pg_temp.claves(j jsonb, llave text default 'motivos') returns text[]
language sql as $$ select array(select m ->> 'clave' from jsonb_array_elements(j -> llave) m) $$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;
create or replace function pg_temp.programar(n text) returns text
language sql as $$
  select coalesce(p.datos ->> 'condicion', 'listo') from public.pendientes p
   where p.estancia_id = pg_temp.k(n) and p.tipo = 'programar_cirugia' and p.estado = 'abierto'
$$;

-- ── Datos: dos unidades; B con cortes propios (transfusión 7, glucosa no operable 300) ──
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000009800a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000009800a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000009800b1', '00000000-0000-0000-0000-0000009800a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000009800b2', '00000000-0000-0000-0000-0000009800a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000009800b1', '00000000-0000-0000-0000-0000009800a1', 40, '{}'),
  ('00000000-0000-0000-0000-0000009800b2', '00000000-0000-0000-0000-0000009800a2', 40,
   '{"censo": {"hb_transfusion": 7, "glucosa_no_operable": 300}}');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000009800f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000009800d' || n)::uuid, true from unnest(array[1, 3, 8, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000009800e1', '00000000-0000-0000-0000-0000009800a1',
   '00000000-0000-0000-0000-0000009800b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000009800f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000009800c1', '00000000-0000-0000-0000-0000009800a1', '00000000-0000-0000-0000-0000009800b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000009800c3', '00000000-0000-0000-0000-0000009800a1', '00000000-0000-0000-0000-0000009800b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000009800c8', '00000000-0000-0000-0000-0000009800a2', '00000000-0000-0000-0000-0000009800b2', 'medico_base', 'Dr. Base Vecino'),
  ('00000000-0000-0000-0000-0000009800c9', '00000000-0000-0000-0000-0000009800a2', '00000000-0000-0000-0000-0000009800b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000009800c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9913950' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000009800c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000009800b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000009800b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000009800d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), ('00000000-0000-0000-0000-0000009800d' || n)::uuid, null, null)).id
  from unnest(array[8, 9]) n;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

create or replace function pg_temp.pedir(est uuid, estudios jsonb, raro text default null) returns uuid
language sql as $$
  select (app.fn_crear_pendiente(est, 'lab_especial', 'Labs de prueba',
            jsonb_build_object('escrito', true, 'estudios', estudios)
            || case when raro is not null then jsonb_build_object('raro', raro) else '{}' end, gen_random_uuid())).id
$$;
create or replace function pg_temp.bateria(est uuid, fijos jsonb, pendiente uuid default null, hace interval default '10 minutes')
returns jsonb language sql as $$
  select app.fn_capturar_bateria(est, now() - hace, gen_random_uuid(), fijos, '[]', true, null, null, pendiente)
$$;
grant execute on all functions in schema pg_temp to public;

-- Protocolo completo menos la VPO, que no quedó apta y pidió algo: el «Laboratorio» que nació.
create or replace function pg_temp.pide_la_vpo(est uuid, que text) returns uuid
language plpgsql as $$
declare m uuid; r jsonb;
begin
  select id into m from public.pendientes where estancia_id = est and tipo = 'vpo' and estado = 'abierto';
  perform app.fn_pendiente_solicitar(m, gen_random_uuid());
  r := app.fn_valoracion_no_apta(m, 'Cardiopatía por estudiar', 'revalora', null,
         jsonb_build_array(jsonb_build_object('que', 'laboratorios', 'texto', que)));
  return (r #>> '{hijos,0,id}')::uuid;
end $$;
create or replace function pg_temp.vpo_apta(est uuid) returns void
language plpgsql as $$
declare m uuid;
begin
  select id into m from public.pendientes where estancia_id = est and tipo = 'vpo' and estado = 'abierto';
  perform app.fn_pendiente_solicitar(m, gen_random_uuid());
  perform app.fn_capturar_valoracion(est, 'vpo', 'apto', p_clave_idempotencia => gen_random_uuid());
end $$;
create or replace function pg_temp.captura(est uuid, pendiente uuid, fijos jsonb, otros jsonb default '[]',
                                           clave uuid default gen_random_uuid(), en timestamptz default now()) returns jsonb
language sql as $$ select app.fn_capturar_bateria(est, en, clave, fijos, otros, true, null, null, pendiente) $$;
create or replace function pg_temp.escrito(est uuid, que text, mas jsonb default '{}') returns uuid
language sql as $$
  select (app.fn_crear_pendiente(est, 'lab_especial', que, '{"escrito": true}'::jsonb || mas, gen_random_uuid())).id
$$;
create or replace function pg_temp.corregir(est uuid) returns text
language sql as $$
  select coalesce(string_agg(descripcion, ', ' order by descripcion), 'nada') from public.pendientes
   where estancia_id = est and estado = 'abierto' and descripcion like 'Corregir%'
$$;
create or replace function pg_temp.motivos(est uuid) returns text[]
language sql as $$
  select array(select m ->> 'clave' from public.estancias e,
                      jsonb_array_elements(app.protocolo_juicio(e, app.semaforo_prequirurgico(e)) -> 'motivos') m where e.id = est)
$$;
create or replace function pg_temp.entra(n int, persona int) returns void
language plpgsql as $$
begin
  perform pg_temp.como(('00000000-0000-0000-0000-0000009800d' || n)::uuid);
  perform pg_temp.entrar_al_piso(('00000000-0000-0000-0000-0000009800c' || persona)::uuid);
end $$;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Qué se reconoce solo y qué no (la misma tabla, en lectura-de-laboratorios.test.ts) ─────────
do $$
declare r record; v jsonb;
begin
  for r in select * from (values
-- texto · estudios con renglón · lo demás · lo que se pregunta de lo demás («?»: no se reconoce)
    ('Química sanguínea de 6 elementos', 'glucosa,creatinina', '', ''),
    ('QS de 3 elementos', 'glucosa,creatinina', '', ''),
    ('Química sanguínea', 'glucosa,creatinina', '', ''),
    ('Química sanguínea completa', 'glucosa,creatinina', '', ''),
    ('Química de 24', 'glucosa,creatinina', '', ''),
    ('QS6', 'glucosa,creatinina', '', ''),
    ('QS 12', 'glucosa,creatinina', '', ''),
    ('QS-3', 'glucosa,creatinina', '', ''),
    ('QS III', 'glucosa,creatinina', '', ''),
    ('QS 6 E', 'glucosa,creatinina', '', ''),
    ('Química clínica 27 parámetros', 'glucosa,creatinina', '', ''),
    ('Hemograma', 'hb', '', ''),
    ('Hemograma completo', 'hb', '', ''),
    ('BHC', 'hb', '', ''),
    ('BH completa', 'hb', '', ''),
    ('B.H. y Q.S.', 'hb,glucosa,creatinina', '', ''),
    ('T.P., T.P.T.', 'tp,ttpa', '', ''),
    ('Biometría hemática completa con diferencial', 'hb', '', ''),
    ('Citometría hemática', 'hb', '', ''),
    ('Nueva hemoglobina de control', 'hb', '', ''),
    ('Repetir Hb en 24 horas', 'hb', '', ''),
    ('BH/QS', 'hb,glucosa,creatinina', '', ''),
    ('BH, QS, TP, TTP, INR', 'hb,tp,glucosa,creatinina,inr,ttpa', '', ''),
    ('BH QS TP TTPa INR', 'hb,tp,glucosa,creatinina,inr,ttpa', '', ''),
    ('BH + QS + tiempos', 'hb,tp,glucosa,creatinina,ttpa', '', ''),
    ('BH con QS y ES', 'hb,glucosa,creatinina', 'ES', ''),
    ('Hb/Hto', 'hb', 'Hto', ''),
    ('Hto', 'hb', 'Hto', ''),
    ('TP/INR', 'tp,inr', '', ''),
    ('TP-INR', 'tp,inr', '', ''),
    ('Tiempos de coagulación', 'tp,ttpa', '', ''),
    ('Tiempo de protrombina y TPT', 'tp,ttpa', '', ''),
    ('Perfil de coagulación', 'tp,ttpa', '', ''),
    ('Perfil preoperatorio', 'hb,tp,plaquetas,glucosa', '', ''),
    ('Prequirúrgicos', 'hb,tp,plaquetas,glucosa', '', ''),
    ('Laboratorios preoperatorios completos', 'hb,tp,plaquetas,glucosa', '', ''),
    ('Rutina preoperatoria', 'hb,tp,plaquetas,glucosa', '', ''),
    ('Cuenta de plaquetas', 'plaquetas', '', ''),
    ('Función renal', 'creatinina', '', ''),
    ('Pruebas de función renal', 'creatinina', '', ''),
    ('Urea y creatinina', 'creatinina', 'Urea', ''),
    ('Glucemia', 'glucosa', '', ''),
    ('Glucosa central', 'glucosa', '', ''),
    ('Solicitar glucosa en ayuno', 'glucosa', '', ''),
    ('Glucosa sérica 260 mg/dL', '', 'Glucosa sérica 260 mg/dL', 'glucosa'),
    ('Perfil tiroideo', 'tsh', '', ''),
    ('Proteína C reactiva', 'pcr', '', ''),
    ('HbA1c', '', 'HbA1c', ''),
    ('Hb A1c', '', 'Hb A1c', ''),
    ('Hemoglobina glucosilada', '', 'Hemoglobina glucosilada', ''),
    ('glucosa y HbA1c', 'glucosa', 'HbA1c', ''),
    ('BH HbA1c', 'hb', 'HbA1c', ''),
    ('Azúcar en sangre', '', 'Azúcar en sangre', 'glucosa'),
    ('Azúcar', '', 'Azúcar', 'glucosa'),
    ('Gluc', '', 'Gluc', 'glucosa'),
    ('Glocosa', '', 'Glocosa', 'glucosa'),
    ('Hb pre', '', 'Hb pre', 'hb'),
    ('Hb pre y glucosa', 'glucosa', 'Hb pre', 'hb'),
    ('proBNP y azúcar en sangre', '', 'proBNP,azúcar en sangre', 'glucosa'),
    ('Proteína C', '', 'Proteína C', 'pcr'),
    ('PCR de tuberculosis', '', 'PCR de tuberculosis', 'pcr'),
    ('Glucosa posprandial', '', 'Glucosa posprandial', 'glucosa'),
    ('Curva de tolerancia a la glucosa', '', 'Curva de tolerancia a la glucosa', 'glucosa'),
    ('Glucosa en orina', '', 'Glucosa en orina', ''),
    ('Depuración de creatinina', '', 'Depuración de creatinina', ''),
    ('Glucosa capilar', '', 'Glucosa capilar', ''),
    ('Glucemia capilar', '', 'Glucemia capilar', ''),
    ('Dxtx', '', 'Dxtx', ''),
    ('Glucosa central y capilar', 'glucosa', 'capilar', ''),
    ('BH y glucosa capilar', 'hb', 'glucosa capilar', ''),
    ('Electrolitos séricos', '', 'Electrolitos séricos', ''),
    ('Sodio y potasio', '', 'Sodio y potasio', ''),
    ('TGO/TGP', '', 'TGO/TGP', ''),
    ('TGO/TGP y glucosa', 'glucosa', 'TGO,TGP', ''),
    ('Pruebas de función hepática', '', 'Pruebas de función hepática', ''),
    ('Perfil de lípidos', '', 'Perfil de lípidos', ''),
    ('Gasometría arterial', '', 'Gasometría arterial', ''),
    ('EGO', '', 'EGO', ''),
    ('BH, QS, examen general de orina', 'hb,glucosa,creatinina', 'examen general de orina', ''),
    ('Grupo y Rh', '', 'Grupo y Rh', ''),
    ('Troponina T de alta sensibilidad', '', 'Troponina T de alta sensibilidad', ''),
    ('proBNP, Hb; sodio', 'hb', 'proBNP,sodio', ''),
    ('factor V y VIII', '', 'factor V y VIII', ''),
    ('Vitamina 1,25', '', 'Vitamina 1,25', '?'),
    ('Estudio Juárez', '', 'Estudio Juárez', '?'),
    ('Paraclínicos', '', 'Paraclínicos', ''),
    ('Laboratorios de control', '', 'Laboratorios de control', ''),
    ('creatinina sérica', 'creatinina', '', ''),
    -- La biometría nunca es de orina; la Hb «en orina» se pregunta.
    ('BH orina', 'hb', 'orina', ''),
    ('bh nueva orina', 'hb', 'orina', ''),
    ('orina BH', 'hb', 'orina', ''),
    ('Hemograma LCR', 'hb', 'LCR', ''),
    ('Hb orina', '', 'Hb orina', 'hb'),
    ('Hemoglobina en orina', '', 'Hemoglobina en orina', 'hb'),
    ('Hematíes en orina', '', 'Hematíes en orina', ''),
    ('Creatinina en orina de 24 horas', '', 'Creatinina en orina de 24 horas', ''),
    -- Capilar (o de orina) y central son dos.
    ('glucosa capilar y central', 'glucosa', 'glucosa capilar', ''),
    ('glucosa capilar y venosa', 'glucosa', 'glucosa capilar', ''),
    ('glucosa capilar/central', 'glucosa', 'glucosa capilar', ''),
    ('glucosa capilar central', 'glucosa', 'glucosa capilar', ''),
    ('glucosa capilar y en sangre', 'glucosa', 'glucosa capilar', ''),
    ('glucosa capilar y de laboratorio', 'glucosa', 'glucosa capilar', ''),
    ('Dxtx y central', 'glucosa', 'Dxtx', ''),
    ('BH, glucosa capilar y central', 'hb,glucosa', 'glucosa capilar', ''),
    ('glucosa en orina y sangre', 'glucosa', 'glucosa en orina', ''),
    ('glucosa en sangre y orina', 'glucosa', 'orina', ''),
    ('glucosa en orina sangre', 'glucosa', 'glucosa en orina', ''),
    ('azúcar en orina y en sangre', 'glucosa', 'azúcar en orina', ''),
    ('glucosa capilar, central', '', 'glucosa capilar,central', '?'),
    ('glucosa en orina, sangre', '', 'glucosa en orina,sangre', '?'),
    ('Glucosa en sangre capilar', '', 'Glucosa en sangre capilar', ''),
    ('glucosa capilar y gasometría venosa', '', 'glucosa capilar y gasometría venosa', ''),
    -- PTT, frecuencias y horas.
    ('PTT', 'ttpa', '', ''),
    ('PT/PTT', 'tp,ttpa', '', ''),
    ('Hb c/8 h', 'hb', '', ''),
    ('Hb cada 8 horas', 'hb', '', ''),
    ('Hb cada 8h', 'hb', '', ''),
    ('Hb diaria', 'hb', '', ''),
    ('Hb a las 10:30', 'hb', '', ''),
    ('Hb a las 8 am', 'hb', '', ''),
    ('BH c/ diferencial', 'hb', '', ''),
    ('BH c/8 h y glucosa capilar c/6 h', 'hb', 'glucosa capilar', ''),
    ('Glucosa capilar c/8 h', '', 'Glucosa capilar c/8 h', ''),
    ('Sodio c/8 h', '', 'Sodio c/8 h', ''),
    ('Hepatitis C/VIH', '', 'Hepatitis C/VIH', '')
    -- fin de la tabla de formas
    ) x (texto, estudios, demas, pregunta) loop
    v := app.lab_pedido_completo('{"escrito": true}', r.texto);
    assert coalesce((select string_agg(k, ',' order by o) from jsonb_array_elements_text(v -> 'estudios') with ordinality y (k, o)), '')
             = (select coalesce(string_agg(k, ',' order by array_position(app.estudios_de_pendiente(), k)), '')
                  from regexp_split_to_table(nullif(r.estudios, ''), ',') k)
           and replace(coalesce(v ->> 'raro', ''), ', ', ',') = r.demas, r.texto || ': ' || v::text;
    -- Lo demás se pregunta si se parece a uno con renglón, o si no se reconoce.
    assert r.pregunta = coalesce((select string_agg(case when app.estudios_parecidos(z) <> '{}'
                                                         then array_to_string(app.estudios_parecidos(z), ',') else '?' end, ',' order by o)
                                    from unnest(app.lab_piezas(v ->> 'raro')) with ordinality y (z, o)
                                   where not (app.lab_leer(z) ->> 'reconocido')::boolean), ''), r.texto || ' pregunta: ' || v::text;
  end loop;
  for r in select * from (values
    ('Hb 8.5', 'hb'),
    ('glucosa 260', 'glucosa'),
    ('Glucosa: 260 mg/dL', 'glucosa'),
    ('gluc 260', 'glucosa'),
    ('hemoglobina 8', 'hb'),
    ('260 de glucosa', 'glucosa'),
    ('Hb 8.5, glucosa 260', 'hb,glucosa'),
    ('azúcar 260', 'glucosa'),
    ('plaquetas 90 mil', 'plaquetas'),
    ('Hb8.5', 'hb'),
    ('HbA1c 9.1', ''),
    ('Hb glucosilada 9', ''),
    ('glucosa en orina 100', ''),
    ('Dxtx 260', ''),
    ('1:160', ''),
    ('1450', ''),
    ('PCR negativo', ''),
    ('14 pg/mL', ''),
    ('Se vieron 3 cristales', ''),
    -- La hora, la orina, el LCR o la capilar solo quitan su tramo.
    ('Hb 8.5 a las 10:30', 'hb'),
    ('10:30 Hb 8.5', 'hb'),
    ('Hb 8.5 10:30 h', 'hb'),
    ('Hb 8.5, glucosa 260, orina normal', 'hb,glucosa'),
    ('orina normal, glucosa 260', 'glucosa'),
    ('glucosa 260 orina normal', 'glucosa'),
    ('Hb 7.9 LCR claro', 'hb'),
    ('LCR claro Hb 7.9', 'hb'),
    ('Hb 7.9 LCR 1:80', 'hb'),
    ('Hb 8.5 anticuerpos 1:80', 'hb'),
    ('Hb 8.5, glucosa capilar 260', 'hb'),
    ('Hb 8.5 glucosa 260 capilar', 'hb'),
    ('Dxtx 260, Hb 8.5', 'hb'),
    ('glucosa capilar 240, central 260', 'glucosa'),
    ('glucosa capilar 240 y glucosa 260', 'glucosa'),
    ('glucosa 260 y capilar 240', 'glucosa'),
    ('Hb capilar 8.5', 'hb'),
    ('BH 8.5', 'hb'),
    ('PTT 60', 'ttpa'),
    ('TP 1:80', ''),
    ('PCR 1 : 80', ''),
    ('glucosa capilar 400', ''),
    ('glucosa 400 capilar', ''),
    ('glucosa: capilar 400', ''),
    ('glucosa 100 en orina', ''),
    ('LCR: glucosa 60', ''),
    ('glucosa en líquido pleural 60', '')
    -- fin de la tabla de resultados
    ) x (texto, estudios) loop
    assert array_to_string(app.lab_valor_nombra(r.texto), ',') = r.estudios, r.texto || ': ' || app.lab_valor_nombra(r.texto)::text;
  end loop;
  -- Barrido: con cualquier acompañante, en cualquier orden y con o sin coma, la Hb y la glucosa no se pierden calladas.
  for r in select t, clave
             from (values ('Hb', 'hb'), ('BH', 'hb'), ('Hemoglobina', 'hb'), ('glucosa central', 'glucosa')) e (e, clave),
                  unnest(array['orina', 'en orina', 'LCR', 'capilar', 'Dxtx', 'glucosa capilar', 'c/8 h', 'cada 8 horas', 'a las 10:30', 'nueva', 'EGO']) a (a),
                  unnest(array[' ', ', ', ' y ', '/']) s (s),
                  lateral (values (e || s || a), (a || s || e), (a || s || e || s || 'de control')) v (t) loop
    v := app.lab_pedido_completo('{"escrito": true}', r.t);
    assert coalesce(v -> 'estudios' ? r.clave, false)
        or exists (select from unnest(app.lab_piezas(v ->> 'raro')) z where not (app.lab_leer(z) ->> 'reconocido')::boolean),
           r.t || ' se pierde: ' || v::text;
  end loop;
  for r in select t, clave
             from (values ('Hb 8.5', 'hb'), ('glucosa 260', 'glucosa'), ('plaquetas 90 mil', 'plaquetas')) e (e, clave),
                  unnest(array['orina normal', 'orina 1:80', 'LCR claro', 'LCR: glucosa 60', 'glucosa en orina 100', 'glucosa capilar 240', 'Dxtx 240',
                               'a las 10:30', '10:30 h', 'anti-DNA 1:80', 'HbA1c 9']) a (a),
                  unnest(array[' ', ', ', ' y ', '; ']) s (s),
                  lateral (values (e || s || a), (a || s || e), (a || s || e || s || 'en ayuno')) v (t) loop
    assert r.clave = any (app.lab_valor_nombra(r.t)), r.t || ' se guardaría como texto';
  end loop;
  assert app.lab_capilar_en('Dxtx a las 10:30: 260') = 260 and app.lab_capilar_en('Hb 8.5, 260 mg/dL por dxtx') = 260
     and app.lab_capilar_en('glucosa 260 capilar') = 260 and app.lab_capilar_en('Hb 8.5, orina normal') is null;
  -- Lo marcado con botón no cambia; su campo de texto, si trae un estudio seguro, va con los marcados.
  assert app.lab_pedido_completo('{"estudios": ["hb"]}', 'Labs: Hb') = '{"estudios": ["hb"]}';
  assert app.lab_pedido_completo('{"estudios": ["hb"], "raro": "glucosa, proBNP"}', 'x')
         = '{"estudios": ["hb", "glucosa"], "raro": "proBNP"}';
end $$;

set local role authenticated;
-- ── 1. Una glucosa de 260 pedida al aceptar la VPO: en A detiene (corte 190); en B, no (300) ──
do $$
declare
  e uuid; p uuid; r jsonb; clave uuid := gen_random_uuid(); x public.pendientes; n int;
begin
  perform pg_temp.entra(1, 1);
  -- Sin esa glucosa sí llega a «Listo para programar»: lo que detiene es ella.
  e := pg_temp.guardar('sin', pg_temp.ingresar('Sin', '9800000001', null));
  perform pg_temp.completar(e);
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('sin')).estado = 'listo_para_programar', (pg_temp.est('sin')).estado::text;

  e := pg_temp.guardar('a', pg_temp.ingresar('Glucosa', '9800000002', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('p', pg_temp.pide_la_vpo(e, 'Glucosa central'));
  assert (pg_temp.p(p)).datos ->> 'para' = 'vpo' and (pg_temp.p(p)).datos -> 'estudios' = '["glucosa"]', (pg_temp.p(p)).datos::text;
  -- Con texto ya no: no llegaba a ninguna parte.
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', p, 'Glucosa 260')) like 'P0001:%día de la toma%';
  r := pg_temp.captura(e, p, '{"glucosa": 260}', clave => clave);
  x := pg_temp.p(p);
  assert x.estado = 'resuelto' and x.cierre_decision = 'hecho' and x.cierre_nota = 'glucosa 260 mg/dL', row_to_json(x)::text;
  assert (select glucosa from public.laboratorios where bateria_id = (r ->> 'bateria_id')::uuid) = 260;
  -- La revaloración lleva el número.
  assert app.hilos_de_valoracion()::text like '%"resultados": ["glucosa 260 mg/dL"]%', app.hilos_de_valoracion()::text;
  -- Repetir la misma clave no duplica nada.
  select count(*) into n from public.laboratorios where estancia_id = e;
  perform pg_temp.captura(e, p, '{"glucosa": 260}', clave => clave);
  assert (select count(*) from public.laboratorios where estancia_id = e) = n, 'repetir no duplica';
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('a')).estado <> 'listo_para_programar', 'detiene';
  assert 'glucosa_alta' = any (pg_temp.motivos(e)), pg_temp.motivos(e)::text;
  assert pg_temp.corregir(e) ~* 'glucosa 260', pg_temp.corregir(e);

  perform pg_temp.entra(9, 9);
  e := pg_temp.guardar('b', pg_temp.ingresar('Vecino', '9800000003', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('bp', pg_temp.pide_la_vpo(e, 'Glucosa central'));
  perform pg_temp.captura(e, p, '{"glucosa": 260}');
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('b')).estado = 'listo_para_programar', 'B: su corte es 300';
  -- Y la vecina no ve ni toca lo de A, tampoco diciendo de qué era.
  assert not exists (select from public.pendientes where estancia_id = pg_temp.k('a'));
  assert not exists (select from public.laboratorios where estancia_id = pg_temp.k('a'));
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{"glucosa": 90}')$q$, pg_temp.k('a'), pg_temp.k('p'))) is not null;
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "x", "valor": "1", "de": "x"}]')$q$,
                                 pg_temp.k('b'), pg_temp.k('p'))) is not null;
end $$;

-- ── 2. La hemoglobina baja, dentro de una biometría; «Deshacer» regresa exactamente eso ──────────
do $$
declare e uuid; p uuid; r jsonb; antes jsonb;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('h', pg_temp.ingresar('Hemoglobina', '9800000004', null));
  perform pg_temp.completar(e);
  p := pg_temp.guardar('hp', pg_temp.pide_la_vpo(e, 'Biometría hemática, proBNP'));
  antes := (pg_temp.p(p)).datos;
  assert pg_temp.corregir(e) = 'nada';
  r := pg_temp.captura(e, p, '{"hb": 8.5, "plaquetas": 210000}', '[{"nombre": "NT-proBNP", "valor": "1450", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).cierre_nota = 'Hb 8.5 g/dL · NT-proBNP 1450 pg/mL', (pg_temp.p(p)).cierre_nota;
  assert pg_temp.corregir(e) ~ 'Hb 8.5', pg_temp.corregir(e);
  assert 'hb_baja' = any (pg_temp.motivos(e)), pg_temp.motivos(e)::text;
  assert (select count(*) from public.laboratorios_personalizados where estancia_id = e and anulado_en is null) = 1;

  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert not exists (select from public.laboratorios where bateria_id = (r ->> 'bateria_id')::uuid and anulado_en is null);
  assert not exists (select from public.laboratorios_personalizados where estancia_id = e and anulado_en is null);
  assert pg_temp.corregir(e) = 'nada', 'se retiró el que nació: ' || pg_temp.corregir(e);
  -- El pendiente vuelve a estar abierto y pide lo mismo que antes.
  select id into p from public.pendientes where estancia_id = e and tipo = 'lab_especial' and estado = 'abierto';
  assert p is not null and (pg_temp.p(p)).datos - 'deshace' - 'deshecho' = antes, (pg_temp.p(p)).datos::text || ' ≠ ' || antes::text;
  assert app.estudios_faltantes((pg_temp.p(p)).datos) = '{hb}';
  -- Y se vuelve a capturar igual.
  perform pg_temp.captura(e, p, '{"hb": 11}', '[{"nombre": "proBNP", "valor": "90", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).estado = 'resuelto';
end $$;

-- ── 3. Por partes, el paquete, lo dudoso y lo que no es de lo pedido ─────────────────────────────
do $$
declare e uuid; p uuid; q uuid; r jsonb;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('m', pg_temp.ingresar('Mano', '9800000005', null));
  -- Por partes: dice lo que falta, y deshacer la primera parte la vuelve a pedir.
  p := pg_temp.escrito(e, 'glucosa, proBNP, Ferritina');
  r := pg_temp.captura(e, p, '{}', '[{"nombre": "proBNP", "valor": "300", "unidad": "pg/mL", "de": "proBNP"}]');
  assert (pg_temp.p(p)).estado = 'abierto' and r #> '{pendiente,falta}' = '["glucosa", "Ferritina"]', r::text;
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert (pg_temp.p(p)).estado = 'abierto' and not (pg_temp.p(p)).datos ? 'raro_capturados', (pg_temp.p(p)).datos::text;
  -- Sin decir de qué pendiente: por su nombre, lo tomado después de pedirlo; lo de ayer, no.
  perform pg_temp.captura(e, null, '{}', '[{"nombre": "proBNP", "valor": "200", "unidad": "pg/mL"}]', en => now() - interval '1 day');
  assert not (pg_temp.p(p)).datos ? 'raro_capturados', 'lo tomado antes de pedirlo no lo contesta';
  perform pg_temp.captura(e, null, '{"glucosa": 110}', '[{"nombre": "nt probnp", "valor": "310", "unidad": "pg/mL"}, {"nombre": "ferritina", "valor": "80"}]',
                          en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto', (pg_temp.p(p)).datos::text;
  -- Procalcitonina «< 0.05» no avisa: pasa. Glucosa «> 500» sí: se pregunta.
  perform pg_temp.captura(e, null, '{}', '[{"nombre": "Procalcitonina", "valor": "< 0.05", "unidad": "ng/mL"}]');
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, null, '{}', '[{"nombre": "Glucosa central", "valor": "> 500"}]')$q$, e)) like '22023: Di qué resultado%';
  -- El paquete se contesta con cualquiera de los suyos.
  p := pg_temp.escrito(e, 'Electrolitos séricos');
  perform pg_temp.captura(e, p, '{}', '[{"nombre": "Sodio", "valor": "128", "unidad": "mEq/L", "de": "Electrolitos séricos"},
                                       {"nombre": "Potasio", "valor": "4.1", "unidad": "mEq/L", "de": "Electrolitos séricos"}]');
  assert (pg_temp.p(p)).cierre_nota = 'Sodio 128 mEq/L · Potasio 4.1 mEq/L', (pg_temp.p(p)).cierre_nota;
  -- «Hb pre»: no se adivina; capturar una Hb no lo cierra, y si la persona dice que es la Hb, sí, y detiene.
  p := pg_temp.escrito(e, 'Hb pre');
  perform pg_temp.captura(e, null, '{"hb": 12}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'abierto';
  perform pg_temp.captura(e, p, '{"hb": 9.1, "de": {"hb": "Hb pre"}}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto' and (pg_temp.p(p)).cierre_nota = 'Hb 9.1 g/dL', (pg_temp.p(p))::text;
  assert (select hb from public.laboratorios where estancia_id = e order by secuencia desc limit 1) = 9.1;
  -- Decir que contesta algo que no se pidió, no.
  q := pg_temp.escrito(e, 'Vitamina D');
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "x", "valor": "1", "de": "proBNP"}]')$q$, e, q))
         like '22023:%no es de lo que se pidió%';
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{"hb": 9, "de": {"hb": "proBNP"}}')$q$, e, q)) like '22023:%';
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, null, '{"hb": 9, "de": {"hb": "proBNP"}}')$q$, e)) like '22023:%';
  -- Un número con el nombre de un estudio con renglón va en su renglón: ahí sí cuenta.
  assert pg_temp.error_de(format($q$select pg_temp.captura(%L, %L, '{}', '[{"nombre": "Glucosa central", "valor": "260"}]')$q$, e, q)) is not null;
end $$;

-- ── 4. Lo que anota la base no se falsifica; la pura foto se dice; lo marcado con botón pide su número ─
do $$
declare e uuid := pg_temp.k('m'); p uuid; d jsonb;
begin
  foreach d in array array['{"del_texto": true}', '{"raro_capturados": {"x": [{"valor": "1"}]}}',
                           '{"raro": "x", "raro_capturados": {"x": [{"valor": "1"}]}}']::jsonb[] loop
    assert pg_temp.error_de(format('select pg_temp.escrito(%L, %L, %L)', e, 'x', d)) like '22023:%', d::text;
  end loop;
  p := pg_temp.guardar('foto', pg_temp.escrito(e, 'Ceruloplasmina'));
  perform pg_temp.guardar('boton', pg_temp.pedir(e, '["tsh"]'));
end $$;
-- La foto, reservada por la persona; el envío de verdad se prueba en 650.
select pg_temp.guardar('f' || x, (app.fn_reservar_adjunto(pg_temp.k('m'), 'documento', 'application/pdf', 90000,
         p_titulo => 'Evidencia de prueba', p_paginas => 1, p_pendiente => pg_temp.k(x)) ->> 'archivo_id')::uuid)
  from unnest(array['foto', 'boton']) x;
reset role;
update public.archivos set subido_en = now(), sha256 = sha256(convert_to(id::text, 'UTF8'))
 where id in (pg_temp.k('ffoto'), pg_temp.k('fboton'));
set local role authenticated;
do $$
begin
  perform app.fn_decidir_pendiente(pg_temp.k('foto'), 'hecho', null);
  assert (pg_temp.p(pg_temp.k('foto'))).cierre_nota = 'Solo foto: no cuenta para los avisos', (pg_temp.p(pg_temp.k('foto')))::text;
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, null)', pg_temp.k('boton'), 'hecho'))
         like 'P0001:%Falta capturar: TSH%', 'ni con foto (11 dic)';
end $$;

-- ── 5. Con otras palabras (lo que halló Quirófano): ninguno llega a «Listo» sin pasar por su renglón ──
do $$
declare e uuid; p uuid; c record; n int := 0;
begin
  perform pg_temp.entra(1, 1);
  for c in select * from (values
    ('Química sanguínea de 6 elementos', '260', '{"glucosa": 260, "creatinina": 1}'::jsonb, 'glucosa_alta'),
    ('QS de 3 elementos', '260', '{"glucosa": 260, "creatinina": 1}', 'glucosa_alta'),
    ('Azúcar en sangre', '260', '{"glucosa": 260, "de": {"glucosa": "Azúcar en sangre"}}', 'glucosa_alta'),
    ('Hemograma', 'Hb 8.5', '{"hb": 8.5}', 'hb_baja'),
    ('BH/QS', '13', '{"hb": 13, "glucosa": 260, "creatinina": 1}', 'glucosa_alta'),
    ('Estudio Juárez', '260', '{"glucosa": 260, "de": {"glucosa": "Estudio Juárez"}}', 'glucosa_alta'),
    ('Paraclínicos', 'glucosa 260', '{"glucosa": 260, "de": {"glucosa": "Paraclínicos"}}', 'glucosa_alta')
    ) x (pide, valor, bien, motivo) loop
    n := n + 1;
    e := pg_temp.ingresar('Palabras ' || n, '98000001' || lpad(n::text, 2, '0'), null);
    perform pg_temp.completar(e);
    p := pg_temp.pide_la_vpo(e, c.pide);
    -- En un solo renglón con el nombre que se pidió, ya no entra.
    assert pg_temp.error_de(format('select pg_temp.captura(%L, %L, %L, %L)', e, p, '{}',
             jsonb_build_array(jsonb_build_object('nombre', c.pide, 'valor', c.valor, 'de', c.pide)))) like '22023:%', c.pide;
    if c.pide = 'BH/QS' then
      perform pg_temp.captura(e, p, '{"hb": 13}');
      assert (pg_temp.p(p)).estado = 'abierto', 'BH/QS: con la Hb sola falta la glucosa';
    end if;
    perform pg_temp.captura(e, p, c.bien, en => clock_timestamp());
    assert (pg_temp.p(p)).estado = 'resuelto', c.pide || ': ' || (pg_temp.p(p)).datos::text;
    perform pg_temp.vpo_apta(e);
    assert (select estado <> 'listo_para_programar' from public.estancias where id = e) and c.motivo = any (pg_temp.motivos(e)),
      c.pide || ': ' || pg_temp.motivos(e)::text;
  end loop;
  -- Lo que de verdad es otro estudio se guarda si la persona lo dijo; sin protocolo no se exige decirlo.
  p := pg_temp.escrito(e, 'Hemoglobina fetal');
  assert pg_temp.error_de(format('select pg_temp.captura(%L, %L, %L, %L)', e, p, '{}',
           '[{"nombre": "Hemoglobina fetal", "valor": "2", "unidad": "%", "de": "Hemoglobina fetal"}]')) like '22023:%Di qué resultado%';
  perform pg_temp.captura(e, p, '{}', '[{"nombre": "Hemoglobina fetal", "valor": "2", "unidad": "%", "de": "Hemoglobina fetal", "confirmado": true}]');
  assert (pg_temp.p(p)).estado = 'resuelto';
  -- Un nombre con renglón no entra ni diciéndolo.
  assert pg_temp.error_de(format('select pg_temp.captura(%L, null, %L, %L)', e, '{}',
           '[{"nombre": "Hemograma", "valor": "8.5", "confirmado": true}]')) like '22023:%renglón%';
end $$;

-- ── 6. Glucosa capilar: solo avisa, con el corte de cada servicio (A 190, B 300) ───────────────────
reset role;
create or replace function pg_temp.avisos(est uuid) returns text
language sql security definer as $$
  select coalesce(string_agg(titulo, ' | ' order by creado_en), 'nada') from public.notificaciones
   where recurso_id = est and tipo = 'labs_alterados_programado' and destinatario_id is null and resuelta_en is null
$$;
create or replace function pg_temp.capilar(est uuid, pendiente uuid, valor text, unidad text default 'mg/dL') returns jsonb
language sql as $$
  select pg_temp.captura(est, pendiente, '{}', jsonb_build_array(jsonb_build_object('nombre', 'Glucosa capilar', 'valor', valor,
           'unidad', unidad) || case when pendiente is not null then '{"de": "Glucosa capilar"}'::jsonb else '{}' end), en => clock_timestamp())
$$;
grant execute on all functions in schema pg_temp to public;
set local role authenticated;
do $$
declare e uuid; p uuid; r jsonb; l uuid; cuerpo text;
begin
  perform pg_temp.entra(1, 1);
  e := pg_temp.guardar('cap', pg_temp.ingresar('Capilar', '9800000120', null));
  perform pg_temp.completar(e);
  p := pg_temp.pide_la_vpo(e, 'Glucosa capilar');
  r := pg_temp.capilar(e, p, '260');
  assert (pg_temp.p(p)).cierre_nota = 'Glucosa capilar 260 mg/dL', (pg_temp.p(p))::text;
  perform pg_temp.vpo_apta(e);
  assert (pg_temp.est('cap')).estado = 'listo_para_programar', 'no detiene: ' || (pg_temp.est('cap')).estado::text;
  assert pg_temp.corregir(e) = 'nada' and not 'glucosa_alta' = any (pg_temp.motivos(e)), 'ni deja pendiente';
  assert pg_temp.avisos(e) like 'Glucosa capilar 260 mg/dL · %', pg_temp.avisos(e);
  -- Corregida a la baja se retira su aviso; de vuelta arriba, avisa otra vez.
  l := (r #>> '{otros,0}')::uuid;
  perform app.fn_corregir_laboratorio_personalizado(l, 'Glucosa capilar', '160', 'mg/dL');
  assert pg_temp.avisos(e) = 'nada', pg_temp.avisos(e);
  perform app.fn_corregir_laboratorio_personalizado(l, 'Glucosa capilar', '210', 'mg/dL');
  assert pg_temp.avisos(e) like 'Glucosa capilar 210%', pg_temp.avisos(e);
  perform app.fn_anular_laboratorio_personalizado(l, 'Se repitió');
  assert pg_temp.avisos(e) = 'nada';
  -- Igual al corte o abajo, no; en mmol/L se convierte.
  perform pg_temp.capilar(e, null, '190');
  assert pg_temp.avisos(e) = 'nada', 'igual no avisa';
  perform pg_temp.capilar(e, null, '10', 'mmol/L');
  assert pg_temp.avisos(e) = 'nada', '180: no';
  r := pg_temp.capilar(e, null, '15', 'mmol/L');
  assert pg_temp.avisos(e) like 'Glucosa capilar 270%', pg_temp.avisos(e);
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert pg_temp.avisos(e) = 'nada', 'deshacer retira el aviso';
  -- Escrita como resultado de «Laboratorios de control» también avisa; la hora no es su número.
  p := pg_temp.escrito(e, 'Laboratorios de control');
  r := pg_temp.captura(e, p, '{}', '[{"nombre": "Laboratorios de control", "valor": "glucosa capilar 400, orina normal", "de": "Laboratorios de control"}]',
                       en => clock_timestamp());
  assert pg_temp.avisos(e) like 'Glucosa capilar 400 mg/dL · %', pg_temp.avisos(e);
  perform app.fn_deshacer_bateria((r ->> 'bateria_id')::uuid);
  assert pg_temp.avisos(e) = 'nada', pg_temp.avisos(e);
  -- La de laboratorio sigue deteniendo.
  perform pg_temp.captura(e, null, '{"glucosa": 260}', en => clock_timestamp());
  assert (pg_temp.est('cap')).estado <> 'listo_para_programar' and 'glucosa_alta' = any (pg_temp.motivos(e));

  perform pg_temp.entra(9, 9);
  e := pg_temp.guardar('capb', pg_temp.ingresar('Capilar B', '9800000121', null));
  perform pg_temp.completar(e);
  perform pg_temp.vpo_apta(e);
  perform pg_temp.capilar(e, null, '260');
  assert pg_temp.avisos(e) = 'nada', 'B: su corte es 300';
  perform pg_temp.capilar(e, null, '301');
  assert pg_temp.avisos(e) like 'Glucosa capilar 301%' and (pg_temp.est('capb')).estado = 'listo_para_programar';
end $$;
reset role;
do $$
begin
  assert (select bool_and(cuerpo like '%Confírmala con una glucosa de laboratorio.%') and count(*) >= 2 from public.notificaciones
           where clave_dedupe like 'censo:glucosa_capilar:%');
  assert not exists (select from public.notificaciones n join public.estancias e on e.id = n.recurso_id
                      where n.clave_dedupe like 'censo:glucosa_capilar:%' and e.servicio_id <> n.servicio_id);
end $$;

-- ── 7. Los que ya estaban abiertos al llegar la migración: aprenden qué piden y se cierran igual ──
reset role;
do $$
declare e uuid := pg_temp.k('m'); p uuid; c uuid;
begin
  perform pg_temp.entra(1, 1);
  p := pg_temp.guardar('viejo', pg_temp.escrito(e, 'Glucosa central'));
  c := pg_temp.guardar('cerrado', pg_temp.escrito(e, 'Sodio'));
  -- Como nacían antes: solo su texto.
  set local session_replication_role = replica;
  update public.pendientes set datos = '{"escrito": true}' where id = p;
  update public.pendientes set datos = '{"escrito": true}', estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho',
                               cierre_nota = 'Sodio 130', cerrado_por = creado_por where id = c;
  set local session_replication_role = origin;
  -- La misma instrucción de la migración.
  update public.pendientes set datos = app.lab_pedido_completo(datos, descripcion)
   where tipo = 'lab_especial' and estado = 'abierto' and datos is distinct from app.lab_pedido_completo(datos, descripcion);
  assert (pg_temp.p(p)).datos = '{"escrito": true, "del_texto": true, "estudios": ["glucosa"]}', (pg_temp.p(p)).datos::text;
  assert (pg_temp.p(c)).datos = '{"escrito": true}' and (pg_temp.p(c)).cierre_nota = 'Sodio 130', 'lo cerrado no se toca';
  perform pg_temp.captura(e, p, '{"glucosa": 260}', en => clock_timestamp());
  assert (pg_temp.p(p)).estado = 'resuelto' and pg_temp.corregir(e) ~* 'glucosa 260', pg_temp.corregir(e);
end $$;
rollback;
