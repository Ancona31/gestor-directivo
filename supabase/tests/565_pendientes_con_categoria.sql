-- Pruebas de 0565 y 0566 (u2; Ángel, 4 dic): pendientes con categoría, la interconsulta con su
-- servicio y su ámbito, la solicitud de donación y lo de «otro servicio» (t6) que pidió Ángel.
--   · A: «Valoración o interconsulta» lleva servicio y ámbito; dentro → 4-30-200 (servicios), fuera →
--     4-30-8 (referencia). La base pone el formato; la otra hoja no cumple el primer tiempo.
--   · B: escrito con categoría: el texto es su nombre y nace en dos tiempos con la hoja de su tipo.
--     Lo mal formado se rechaza. El médico de base y el jefe (prioritario) lo piden igual.
--   · C: donadores con paquetes (1–10) y tipo de sangre; su hoja lleva «donacion».
--   · D1: «A cargo de otro servicio» (el operado que sale) es manejo conjunto, sin egreso.
--   · D2: el que llegó de otro servicio y se queda en su cama cuenta en la carga real y en la
--     sobreocupación de Ortopedia (no en sus camas propias); el manejo conjunto en cama ajena también.
-- Dos unidades: la vecina no ve ni toca nada. Sin hora fija.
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
create or replace function pg_temp.ingresar(nombre text, nss text, cama text default null,
                                            via public.via_ingreso default 'urgencias',
                                            detalle text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => via, p_nss => nss, p_agregado => '1M1980OR', p_diagnostico_texto => 'Fractura de prueba',
    p_cama => cama, p_via_ingreso_detalle => detalle, p_ingreso_en => now() - interval '1 day',
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false,
    p_requiere_protocolo => false) ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes where id = $1 $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000565a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000565a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000565b1', '00000000-0000-0000-0000-0000000565a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000565b2', '00000000-0000-0000-0000-0000000565a2', 'Ortopedia B', 'ortopedia');
-- Dos camas censables en A (sin catálogo de camas: el parámetro manda).
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, case when id = '00000000-0000-0000-0000-0000000565b1' then 2 else 10 end, '{}'
  from public.servicios where id::text like '00000000-0000-0000-0000-0000000565b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000565f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000565d' || n)::uuid, true from unnest(array[1, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000565e1', '00000000-0000-0000-0000-0000000565a1',
   '00000000-0000-0000-0000-0000000565b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000565f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000565c1', '00000000-0000-0000-0000-0000000565a1', '00000000-0000-0000-0000-0000000565b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000565c3', '00000000-0000-0000-0000-0000000565a1', '00000000-0000-0000-0000-0000000565b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000565c9', '00000000-0000-0000-0000-0000000565a2', '00000000-0000-0000-0000-0000000565b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000565c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9985650' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000565c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000565b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000565b2') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000565d' || n)::uuid, null, null)).id
  from unnest(array[1, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000565d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;

-- ── 0. Estructura ──────────────────────────────────────────────────────────────
do $$
begin
  assert app.formatos_de_pendiente('interconsulta') = '{servicios,referencia}';
  assert app.formatos_de_pendiente('otra_unidad') = '{referencia}';
  assert app.formatos_de_pendiente('lab_especial') = '{estudios}' and app.formatos_de_pendiente('rx_control') = '{estudios}';
  assert app.formatos_de_pendiente('donadores') = '{transfusion}';
  assert not has_function_privilege('authenticated', 'app.pendiente_datos_pedido()', 'EXECUTE');
  assert exists (select from pg_trigger where tgname = 'datos_pedido' and tgrelid = 'public.pendientes'::regclass);
  assert not exists (select from pg_trigger where tgname in ('donadores_al_nacer', 'donadores_al_imprimir')),
    'los donadores ya no comparten la hoja de «Transfundir»';
  assert exists (select from pg_trigger where tgname = 'donadores_al_deshacer'), 'lo ya compartido se deshace igual';
  assert 'donacion' = any (app.llaves_contenido_formato('transfusion'))
     and 'tipo_sangre' = any (app.llaves_contenido_formato('transfusion'));
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000565d9');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000565c9');
select pg_temp.como('00000000-0000-0000-0000-0000000565d3');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000565c3');
select pg_temp.como('00000000-0000-0000-0000-0000000565d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000565c1');

-- ── A. Interconsulta con su servicio y su ámbito ────────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Interconsulta', '5650000001', '101'));
  d public.pendientes; f public.pendientes; otra public.pendientes; h public.formatos_emitidos;
begin
  -- Dentro de la unidad: 4-30-200 («servicios»).
  d := app.fn_crear_pendiente(e, 'interconsulta', 'Medicina Interna',
                              '{"servicio": "  Medicina   Interna ", "ambito": "dentro", "formato": "referencia"}');
  perform pg_temp.guardar('dentro', d.id);
  assert d.datos ->> 'servicio' = 'Medicina Interna' and d.datos ->> 'ambito' = 'dentro'
     and d.datos ->> 'formato' = 'servicios', 'la base pone el formato según el ámbito: ' || d.datos::text;
  -- Fuera de la unidad: 4-30-8 («referencia»). A la vez que la otra (por texto).
  f := app.fn_crear_pendiente(e, 'interconsulta', 'Cardiología', '{"servicio": "Cardiología", "ambito": "fuera"}');
  perform pg_temp.guardar('fuera', f.id);
  assert f.id <> d.id and f.datos ->> 'formato' = 'referencia', f.datos::text;
  assert (select count(*) from public.pendientes where estancia_id = e and tipo = 'interconsulta' and estado = 'abierto') = 2;
  -- El mismo servicio otra vez: el mismo pendiente.
  otra := app.fn_crear_pendiente(e, 'interconsulta', 'medicina interna', '{"servicio": "Medicina Interna", "ambito": "dentro"}');
  assert otra.id = d.id;

  -- Primer tiempo: solo su hoja lo cumple.
  h := app.fn_emitir_formato(e, 'servicios', '{"para": "Cardiología"}', f.id, gen_random_uuid(), true);
  assert (pg_temp.sol(f.id)).id is null, 'la 4-30-200 no cumple la interconsulta fuera de la unidad';
  assert pg_temp.error_de(format('select app.fn_marcar_solicitud_impresa(%L)', h.id)) like '22023:%';
  h := app.fn_emitir_formato(e, 'referencia', '{"especialidad": "Cardiología"}', f.id, gen_random_uuid(), false);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  assert (pg_temp.sol(f.id)).formato_emitido_id = h.id;
  h := app.fn_emitir_formato(e, 'servicios', '{"para": "Medicina Interna"}', d.id, gen_random_uuid(), false);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  assert (pg_temp.sol(d.id)).formato_emitido_id = h.id;

  -- Lo mal formado no entra.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'interconsulta', 'X', '{"servicio": "X", "ambito": "lejos"}')$q$, e))
         like '22023:%dentro o fuera%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'interconsulta', 'X', '{"servicio": "  ", "ambito": "dentro"}')$q$, e))
         like '22023:%servicio%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'interconsulta', null, '{"servicio": "X", "ambito": "dentro"}')$q$, e))
         like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'otro', 'X', '{"servicio": "X", "ambito": "dentro"}')$q$, e))
         like '22023:%interconsulta%';
  -- Lo de antes (sin ámbito) no cambia: la interconsulta del hilo, «servicio» sin ámbito.
  otra := app.fn_crear_pendiente(e, 'interconsulta', 'Neurología', '{"servicio": "Neurología"}');
  assert not otra.datos ? 'ambito' and not otra.datos ? 'formato';
end $$;

-- ── B. Escrito con categoría ────────────────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('e');
  l public.pendientes; r public.pendientes; u public.pendientes; i public.pendientes; s public.pendientes;
  h public.formatos_emitidos;
begin
  l := app.fn_crear_pendiente(e, 'lab_especial', 'Solicitar PCR de tuberculosis', '{"escrito": true}');
  perform pg_temp.guardar('lab', l.id);
  assert l.descripcion = 'Solicitar PCR de tuberculosis' and (l.datos -> 'escrito')::boolean;
  assert app.pendiente_de_solicitud(l.tipo) and (pg_temp.sol(l.id)).id is null, 'nace en «pedir»';
  h := app.fn_emitir_formato(e, 'estudios', '{"laboratorio": {"estudios": [], "otros": "PCR de tuberculosis"}}',
                             l.id, gen_random_uuid(), false);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  assert (pg_temp.sol(l.id)).formato_emitido_id = h.id, 'segundo tiempo: recabar';
  perform app.fn_capturar_bateria(e, now(), gen_random_uuid(), '{}',
                                   '[{"nombre": "PCR de tuberculosis", "valor": "Negativo"}]', p_con_hora => true, p_pendiente => l.id);
  assert (pg_temp.p(l.id)).estado = 'resuelto';

  r := app.fn_crear_pendiente(e, 'rx_control', 'TAC de columna lumbar', '{"escrito": true}');
  assert app.pendiente_de_solicitud(r.tipo) and app.formatos_de_pendiente(r.tipo) = '{estudios}';
  u := app.fn_crear_pendiente(e, 'otra_unidad', 'Envío a Oncología del CMN', '{"escrito": true}');
  assert app.pendiente_de_solicitud(u.tipo) and app.formatos_de_pendiente(u.tipo) = '{referencia}';
  i := app.fn_crear_pendiente(e, 'interconsulta', 'Valorar por Hematología la anemia',
                              '{"escrito": true, "servicio": "Hematología", "ambito": "dentro"}');
  assert i.datos ->> 'formato' = 'servicios' and i.descripcion = 'Valorar por Hematología la anemia';
  -- Pendiente simple: un solo paso; se cierra con o sin nota.
  s := app.fn_crear_pendiente(e, 'otro', 'Llamar al familiar');
  assert not app.pendiente_de_solicitud(s.tipo);
  perform app.fn_resolver_pendiente(s.id, null);
  assert (pg_temp.p(s.id)).estado = 'resuelto';

  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'interconsulta', 'Algo', '{"escrito": true}')$q$, e))
         like '22023:%servicio%', 'la interconsulta escrita también dice a qué servicio';
  -- 0604 (n1): la curación también se escribe; un tipo fuera de la lista de «Agregar pendiente», no.
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'ecg', 'Algo', '{"escrito": true}')$q$, e))
         like '22023:%no existe%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'lab_especial', 'Algo', '{"escrito": "sí"}')$q$, e))
         like '22023:%';
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'rx_control', null, '{"escrito": true}')$q$, e))
         like '22023:%Escribe%';
end $$;

-- ── B. El médico de base y el jefe piden con categoría ─────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000565d3');
do $$
declare r jsonb; p public.pendientes;
begin
  r := app.fn_pedir_pendiente(pg_temp.k('e'), 'lab_especial', 'Procalcitonina', null, null,
         '{"escrito": true, "solicitado_por": {"id": "00000000-0000-0000-0000-0000000565e1", "nombre": "Jefe"}}');
  p := pg_temp.p((r ->> 'pendiente_id')::uuid);
  assert p.tipo = 'lab_especial' and (p.datos -> 'escrito')::boolean, p.datos::text;
  assert p.datos -> 'solicitado_por' ->> 'id' = '00000000-0000-0000-0000-0000000565c3', 'la leyenda no se imita';
  r := app.fn_pedir_pendiente(pg_temp.k('e'), 'interconsulta', 'Endocrinología', null, null,
                              '{"servicio": "Endocrinología", "ambito": "fuera"}');
  assert (pg_temp.p((r ->> 'pendiente_id')::uuid)).datos ->> 'formato' = 'referencia';
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'otro', 'x', null, null, '[1]')$q$, pg_temp.k('e')))
         like '22023:%';
  -- Sin datos, como antes.
  r := app.fn_pedir_pendiente(pg_temp.k('e'), 'curacion');
  assert r ->> 'pendiente_id' is not null;
end $$;

select pg_temp.como('00000000-0000-0000-0000-0000000565f1');
do $$
declare r jsonb; p public.pendientes;
begin
  r := app.fn_pendiente_prioritario_crear(pg_temp.k('e'), 'interconsulta', 'Valorar por Neumología', null, null, null,
         '{"escrito": true, "servicio": "Neumología", "ambito": "dentro", "solicitado_por": {"id": "x"}}');
  p := pg_temp.p((r ->> 'pendiente_id')::uuid);
  assert p.del_jefe and p.datos ->> 'formato' = 'servicios' and not p.datos ? 'solicitado_por', p.datos::text;
  assert (r ->> 'prioridad_id') is not null;
end $$;

-- ── C. Donadores: cuántos paquetes y su solicitud de donación ──────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000565d1');
do $$
declare
  e uuid := pg_temp.guardar('e2', pg_temp.ingresar('Donadores', '5650000002', '102'));
  d public.pendientes; t public.pendientes; h public.formatos_emitidos;
begin
  foreach t.descripcion in array array['{"paquetes": 0}', '{"paquetes": 11}', '{"paquetes": 2.5}', '{"paquetes": "2"}',
                                        '{"paquetes": 2, "tipo_sangre": "Z+"}', '{"tipo_sangre": "O+"}'] loop
    assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'donadores', null, %L)$q$, e, t.descripcion))
           like '22023:%', t.descripcion;
  end loop;
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'transfundir', null, '{"paquetes": 2}')$q$, e))
         like '22023:%donadores%';
  d := app.fn_crear_pendiente(e, 'donadores', null, '{"paquetes": 4, "tipo_sangre": "AB-"}');
  assert d.datos ->> 'paquetes' = '4' and d.datos ->> 'tipo_sangre' = 'AB-';
  -- Su hoja: la de hemoderivados con la leyenda (donacion) y el tipo de sangre.
  h := app.fn_emitir_formato(e, 'transfusion',
         '{"producto": "concentrado", "prioridad": "ordinaria", "paquetes": 4, "donacion": true, "tipo_sangre": "AB-"}',
         d.id, gen_random_uuid(), false);
  perform app.fn_marcar_solicitud_impresa(h.id, gen_random_uuid());
  assert (pg_temp.sol(d.id)).formato_emitido_id = h.id;
  assert (h.contenido ->> 'donacion')::boolean, h.contenido::text;
  -- «Transfundir» del mismo paciente pide su propia hoja: no hereda la de donación.
  t := app.fn_crear_pendiente(e, 'transfundir');
  assert (pg_temp.sol(t.id)).id is null;
  -- Lo de antes (sin paquetes) sigue naciendo igual.
  assert (app.fn_crear_pendiente(pg_temp.ingresar('Donadores viejos', '5650000003', '103'), 'donadores')).datos = '{}';
end $$;

-- ── D1. «A cargo de otro servicio» es manejo conjunto, sin egreso ──────────────
do $$
declare e uuid := pg_temp.k('e2'); r jsonb;
begin
  r := app.fn_a_cargo_otro_servicio(e, 'Infarto', 'Cardiología');
  assert (select count(*) from public.manejos_conjuntos where estancia_id = e and concluido_en is null) = 1, r::text;
  assert (select egreso_en is null and egreso_tipo is null from public.estancias where id = e), 'sigue en el censo';
end $$;

-- ── D2. De otro servicio, se queda en su cama: cuenta en la carga real ─────────
do $$
declare
  antes record; despues record; e uuid;
begin
  select * into antes from app.ocupacion_servicio('00000000-0000-0000-0000-0000000565b1');
  -- Hasta aquí: «Interconsulta» (101), «Donadores viejos» (103) en camas propias y «Donadores» (102)
  -- en manejo conjunto conservando su cama propia: 3 pacientes, 3 en la carga real, 2 camas → 150 %.
  assert antes.pacientes = 3 and antes.carga_real = 3 and antes.camas_propias_ocupadas = 3, to_jsonb(antes)::text;
  e := pg_temp.ingresar('Llegó de MI', '5650000004', 'MI-12', 'otro_servicio', 'Medicina Interna');
  perform pg_temp.guardar('ajena', e);
  assert (select cama_ajena from public.estancias where id = e);
  select * into despues from app.ocupacion_servicio('00000000-0000-0000-0000-0000000565b1');
  assert despues.pacientes = 4 and despues.prestadas = antes.prestadas + 1, to_jsonb(despues)::text;
  assert despues.carga_real = antes.carga_real + 1, 'cuenta en la carga real de Ortopedia';
  assert despues.camas_propias_ocupadas = antes.camas_propias_ocupadas, 'no en sus camas propias';
  assert despues.carga_real_pct = 200 and despues.sobreocupacion = 100, 'y en la sobreocupación: ' || to_jsonb(despues)::text;
  assert despues.en_cama_ajena = antes.en_cama_ajena + 1;
  -- En manejo conjunto en esa cama ajena: también cuenta (regla vigente, 0243: a cargo de otro cuenta).
  perform app.fn_a_cargo_otro_servicio(e, 'Neumonía', 'Medicina Interna');
  select * into despues from app.ocupacion_servicio('00000000-0000-0000-0000-0000000565b1');
  assert despues.a_cargo_de_otro = antes.a_cargo_de_otro + 1 and despues.carga_real = antes.carga_real + 1,
    to_jsonb(despues)::text;
end $$;

-- ── La vecina no ve ni toca nada ──────────────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000565d9');
do $$
declare b uuid; d public.pendientes; o record;
begin
  assert not exists (select from public.pendientes), 'no ve pendientes de la unidad A';
  assert not exists (select from public.manejos_conjuntos);
  assert pg_temp.error_de(format($q$select app.fn_crear_pendiente(%L, 'interconsulta', 'X', '{"servicio": "X", "ambito": "dentro"}')$q$,
                                 pg_temp.k('e'))) like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_pedir_pendiente(%L, 'lab_especial', 'X', null, null, '{"escrito": true}')$q$,
                                 pg_temp.k('e'))) like '42501:%';
  select * into o from app.ocupacion_servicio('00000000-0000-0000-0000-0000000565b1');
  assert coalesce(o.pacientes, 0) = 0, 'la ocupación de A no le dice nada';
  -- Lo suyo funciona igual y no se cruza con A.
  b := pg_temp.ingresar('Vecina', '5650000009', '201');
  d := app.fn_crear_pendiente(b, 'interconsulta', 'Medicina Interna', '{"servicio": "Medicina Interna", "ambito": "fuera"}');
  assert d.datos ->> 'formato' = 'referencia' and d.servicio_id = '00000000-0000-0000-0000-0000000565b2';
  assert (select count(*) from public.pendientes) = 1;
end $$;

rollback;
