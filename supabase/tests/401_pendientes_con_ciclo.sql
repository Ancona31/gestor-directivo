-- Pruebas de 0401: pendientes que cierran su ciclo con un formato. Primer tiempo («pedir») cumplido al
-- imprimir su hoja (folio, quién, cuándo) o con «Ya la entregué sin imprimir»; el MISMO pendiente pasa a
-- «recabar» (fila intacta, nacio_en intacto) y se cierra con su captura o «Ya está»; «Deshacer»
-- regresa al tiempo anterior y el reabierto hereda la solicitud; la cadena de laboratorios ya no abre
-- «¿Ya se tomaron?»; «Otro» se cierra con nota o foto; médicos de base no completan (ni por la
-- base) pero asignan; el jefe asigna y dirige; la unidad vecina no ve ni toca nada. Sin hora fija.
begin;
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
create or replace function pg_temp.ingresar(nombre text, nss text) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M1990OR',
    p_diagnostico_texto => 'Fractura de prueba') ->> 'estancia_id')::uuid
$$;
create or replace function pg_temp.p(id uuid) returns public.pendientes
language sql as $$ select * from public.pendientes x where x.id = p.id $$;
-- La solicitud vigente de un pendiente (o null).
create or replace function pg_temp.sol(pendiente uuid) returns public.pendiente_solicitudes
language sql as $$
  select * from public.pendiente_solicitudes s where s.pendiente_id = pendiente and s.deshecha_en is null
$$;
create or replace function pg_temp.subir(archivo uuid) returns void
language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select a.bucket, a.ruta, auth.uid(), jsonb_build_object('size', a.bytes, 'mimetype', a.mime)
    from public.archivos a where a.id = archivo
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- Unidad A (…a1/b1): jefe (e1, auth f1), Res Uno (c1/d1), Res Dos (c2/d2), Dra. Base (médico de
-- base, c3/d3). Unidad B (…a2/b2): Res Vecino (c9/d9).
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000401a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000401a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000401b1', '00000000-0000-0000-0000-0000000401a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000401b2', '00000000-0000-0000-0000-0000000401a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
select id, unidad_id, 10, '{}' from public.servicios where id::text like '00000000-0000-0000-0000-0000000401b%';
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000401f1', false);
insert into auth.users (id, is_anonymous)
select ('00000000-0000-0000-0000-0000000401d' || n)::uuid, true from unnest(array[1, 2, 3, 9]) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000401e1', '00000000-0000-0000-0000-0000000401a1',
   '00000000-0000-0000-0000-0000000401b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000401f1');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000401c1', '00000000-0000-0000-0000-0000000401a1', '00000000-0000-0000-0000-0000000401b1', 'residente', 'Res Uno Prueba'),
  ('00000000-0000-0000-0000-0000000401c2', '00000000-0000-0000-0000-0000000401a1', '00000000-0000-0000-0000-0000000401b1', 'residente', 'Res Dos Prueba'),
  ('00000000-0000-0000-0000-0000000401c3', '00000000-0000-0000-0000-0000000401a1', '00000000-0000-0000-0000-0000000401b1', 'medico_base', 'Dra. Base Prueba'),
  ('00000000-0000-0000-0000-0000000401c9', '00000000-0000-0000-0000-0000000401a2', '00000000-0000-0000-0000-0000000401b2', 'residente', 'Res Vecino Prueba');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado)
select p.id, p.unidad_id, p.servicio_id, null, 'R2' from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000401c%' and p.tipo = 'residente';
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
select p.id, p.unidad_id, p.servicio_id, '9984010' || right(p.id::text, 1), null, null from public.personal p
 where p.id::text like '00000000-0000-0000-0000-0000000401c%' and p.tipo = 'medico_base';
create temp table tok as select app.crear_enlace('00000000-0000-0000-0000-0000000401b1', 'personal') as a,
                                app.crear_enlace('00000000-0000-0000-0000-0000000401b2', 'personal') as b;
select (app.canjear_enlace((select a from tok), ('00000000-0000-0000-0000-0000000401d' || n)::uuid, null, null)).id
  from unnest(array[1, 2, 3]) n;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000401d9', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated;
grant select on k to service_role;

-- ── 0. Privilegios, políticas y tipos ──────────────────────────────────────────
do $$
begin
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.pendiente_solicitudes'::regclass);
  assert has_table_privilege('authenticated', 'public.pendiente_solicitudes', 'SELECT');
  assert not has_table_privilege('authenticated', 'public.pendiente_solicitudes', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.pendiente_solicitudes', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.pendiente_solicitudes', 'DELETE');
  assert not has_table_privilege('anon', 'public.pendiente_solicitudes', 'SELECT');
  assert not has_table_privilege('service_role', 'public.pendiente_solicitudes', 'DELETE');
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'pendiente_solicitudes') = 1;
  assert not exists (select from pg_policies where tablename = 'pendiente_solicitudes' and qual = 'true');
  assert has_function_privilege('authenticated', 'app.fn_pendiente_solicitar(uuid, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_asignar_pendiente(uuid, uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.exigir_quien_completa()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.registrar_solicitud(public.pendientes, text, uuid, integer, uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.solicitudes_de_pendientes()', 'EXECUTE');
  -- Cada pendiente rápido de formato tiene su hoja; curación no es solicitud (donadores sí, desde
  -- 0551: usan la solicitud de hemoderivados).
  assert app.formatos_de_pendiente('interconsulta') = '{servicios}';
  assert app.formatos_de_pendiente('otra_unidad') = '{referencia}';
  assert app.formatos_de_pendiente('hoja_quirurgica') = '{hoja_quirurgica}';
  assert app.formatos_de_pendiente('consentimiento') = '{consentimiento}';
  assert app.formatos_de_pendiente('material_osteosintesis') = '{material}';
  assert app.pendiente_de_solicitud('transfundir') and app.pendiente_de_solicitud('rx_control');
  assert not app.pendiente_de_solicitud('curacion') and app.pendiente_de_solicitud('donadores')
     and not app.pendiente_de_solicitud('otro') and not app.pendiente_de_solicitud('labs_tomados');
  assert app.grupo_pendiente('interconsulta') = 'interconsultas' and app.grupo_pendiente('otra_unidad') = 'tercer_nivel'
     and app.grupo_pendiente('consentimiento') = 'quirofano';
end $$;

set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000401d9');
select app.declarar_personal('00000000-0000-0000-0000-0000000401c9');
select pg_temp.como('00000000-0000-0000-0000-0000000401d3');
select app.declarar_personal('00000000-0000-0000-0000-0000000401c3');
select pg_temp.como('00000000-0000-0000-0000-0000000401d2');
select app.declarar_personal('00000000-0000-0000-0000-0000000401c2');
select pg_temp.como('00000000-0000-0000-0000-0000000401d1');
select app.declarar_personal('00000000-0000-0000-0000-0000000401c1');

-- ── 1. Imprimir la solicitud cumple el primer tiempo ────────────────────────────
do $$
declare
  e uuid := pg_temp.guardar('e', pg_temp.ingresar('Ciclo A', '4010000001'));
  p public.pendientes;
  antes jsonb;
  h public.formatos_emitidos;
  h2 public.formatos_emitidos;
  s public.pendiente_solicitudes;
  r jsonb;
begin
  p := app.fn_crear_pendiente(e, 'rx_control');
  perform pg_temp.guardar('rx', p.id);
  antes := to_jsonb(pg_temp.p(p.id));
  assert pg_temp.sol(p.id) is null or (pg_temp.sol(p.id)).id is null, 'nace en «pedir»';
  -- Hoja de otro formato: no la admite.
  assert pg_temp.error_de(format($q$select app.fn_emitir_formato(%L, 'referencia', '{"motivo": 1}', %L, %L)$q$,
                                 e, p.id, gen_random_uuid())) like '22023:%';
  h := app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"], "proyecciones": ["AP"]}}',
                             p.id, gen_random_uuid());
  s := pg_temp.sol(p.id);
  assert s.modo = 'impresa' and s.formato_emitido_id = h.id and s.folio = h.folio
     and s.registrada_por = '00000000-0000-0000-0000-0000000401c1' and s.desde = now(), to_jsonb(s)::text;
  assert s.servicio_id = '00000000-0000-0000-0000-0000000401b1' and s.unidad_id = '00000000-0000-0000-0000-0000000401a1';
  -- La fila del pendiente no se tocó (ni su nacimiento).
  assert to_jsonb(pg_temp.p(p.id)) = antes, 'fila intacta';
  -- Otra hoja (no reimpresión) y una reimpresión: la solicitud es la misma, con el primer folio.
  h2 := app.fn_emitir_formato(e, 'estudios', '{"rayos": {"regiones": ["huesos"]}}', p.id, gen_random_uuid());
  perform app.fn_reimprimir_formato(h.id, gen_random_uuid());
  assert (select count(*) from public.pendiente_solicitudes x where x.pendiente_id = p.id) = 1;
  assert (pg_temp.sol(p.id)).folio = h.folio and h2.folio > h.folio;
  -- La lectura de la app: modo, folio, formato, quién.
  select x into r from jsonb_array_elements(app.solicitudes_de_pendientes()) x where x ->> 'pendiente_id' = p.id::text;
  assert r ->> 'modo' = 'impresa' and (r ->> 'folio')::int = h.folio and r ->> 'formato' = 'estudios'
     and r -> 'por' ->> 'nombre' = 'Res Uno Prueba' and r -> 'por' ->> 'grado' = 'R2', r::text;
  -- «Ya está» lo cierra; el cierre queda con su nota.
  r := app.fn_decidir_pendiente(p.id, 'hecho', 'Rx en el expediente');
  assert r #>> '{pendiente,estado}' = 'resuelto' and r #>> '{pendiente,cierre_nota}' = 'Rx en el expediente', r::text;
  assert not exists (select from jsonb_array_elements(app.solicitudes_de_pendientes()) x
                      where x ->> 'pendiente_id' = p.id::text), 'solo de pendientes abiertos';
  -- Deshacer el cierre: el renglón nuevo sigue en «recabar» desde el mismo momento.
  r := app.fn_deshacer_pendiente(p.id);
  perform pg_temp.guardar('rx2', (r -> 'pendiente' ->> 'id')::uuid);
  assert pg_temp.k('rx2') <> p.id and (pg_temp.p(pg_temp.k('rx2'))).nacio_en = p.nacio_en;
  assert (pg_temp.sol(pg_temp.k('rx2'))).desde = s.desde and (pg_temp.sol(pg_temp.k('rx2'))).heredada_de = s.id
     and (pg_temp.sol(pg_temp.k('rx2'))).folio = h.folio;
end $$;

-- ── 2. «Ya la entregué sin imprimir», deshacer y transfundir ─────────────────────
do $$
declare
  e uuid := pg_temp.k('e');
  p public.pendientes;
  clave uuid := gen_random_uuid();
  r jsonb;
begin
  p := app.fn_crear_pendiente(e, 'transfundir');
  perform pg_temp.guardar('tr', p.id);
  r := app.fn_pendiente_solicitar(p.id, clave);
  assert r #>> '{solicitud,modo}' = 'sin_imprimir' and not (r ->> 'repetida')::boolean, r::text;
  assert (app.fn_pendiente_solicitar(p.id, clave) ->> 'repetida')::boolean, 'mismo toque: lo mismo';
  assert (app.fn_pendiente_solicitar(p.id) #>> '{solicitud,id}') = r #>> '{solicitud,id}', 'otro toque: la vigente';
  -- Solo pendientes de solicitud.
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)',
                                 (app.fn_crear_pendiente(e, 'curacion')).id)) like '22023:%';
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)', gen_random_uuid())) like 'P0002:%';
end $$;
-- Otro residente no deshace lo que registró Res Uno.
select pg_temp.como('00000000-0000-0000-0000-0000000401d2');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('tr'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000401d1');
do $$
declare r jsonb; p public.pendientes := pg_temp.p(pg_temp.k('tr'));
begin
  r := app.fn_deshacer_pendiente(p.id);
  assert r -> 'solicitud_deshecha' ->> 'pendiente_id' = p.id::text and (pg_temp.sol(p.id)).id is null, r::text;
  assert (pg_temp.p(p.id)).estado = 'abierto' and (pg_temp.p(p.id)).nacio_en = p.nacio_en, 'el mismo, en «pedir»';
  assert (select count(*) from public.pendiente_solicitudes x where x.pendiente_id = p.id and x.deshecha_en is not null) = 1,
    'lo deshecho queda registrado';
  -- Imprime la solicitud de transfusión y se cierra con «Ya se transfundió».
  perform app.fn_emitir_formato(pg_temp.k('e'), 'transfusion', '{"producto": "concentrado", "paquetes": 2}', p.id,
                                gen_random_uuid());
  assert (pg_temp.sol(p.id)).modo = 'impresa';
  r := app.fn_decidir_pendiente(p.id, 'hecho', 'Ya se transfundió · 2 paquetes');
  assert r #>> '{pendiente,cierre_nota}' = 'Ya se transfundió · 2 paquetes';
end $$;

-- ── 3. Laboratorios: ya no nace «¿Ya se tomaron?»; la captura cierra; VPO con su valoración ──
do $$
declare
  e uuid := pg_temp.k('e');
  labs uuid := (select id from public.pendientes where estancia_id = pg_temp.k('e') and tipo = 'labs_prequirurgicos'
                  and estado = 'abierto');
  vpo uuid := (select id from public.pendientes where estancia_id = pg_temp.k('e') and tipo = 'vpo' and estado = 'abierto');
  r jsonb;
begin
  assert labs is not null, 'urgencias abre labs prequirúrgicos';
  r := app.fn_resolver_pendiente(labs);
  assert (r ->> 'avanzo')::boolean and r #>> '{pendiente,estado}' = 'abierto' and (pg_temp.sol(labs)).modo = 'sin_imprimir';
  assert not exists (select from public.pendientes x where x.estancia_id = e and x.tipo = 'labs_tomados');
  perform app.fn_capturar_laboratorios(e, 13, 12, 250000, null, null, now());
  assert (pg_temp.p(labs)).estado = 'resuelto' and (pg_temp.p(labs)).cierre_nota = 'Resultados capturados';
  if vpo is not null then
    perform app.fn_emitir_formato(e, 'servicios', '{"para": "Medicina Interna", "motivo": "VPO"}', vpo, gen_random_uuid());
    assert (pg_temp.sol(vpo)).modo = 'impresa';
    perform app.fn_capturar_valoracion(e, 'vpo', 'apto');
    assert (pg_temp.p(vpo)).estado = 'resuelto', 'la valoración cierra el segundo tiempo';
  end if;
  -- Los rápidos nuevos se agregan con un toque y nacen en «pedir».
  assert (app.fn_crear_pendiente(e, 'otra_unidad')).tipo = 'otra_unidad';
  assert (app.fn_crear_pendiente(e, 'interconsulta')).tipo = 'interconsulta';
  assert (app.fn_crear_pendiente(e, 'hoja_quirurgica')).tipo = 'hoja_quirurgica';
  assert (app.fn_crear_pendiente(e, 'consentimiento')).tipo = 'consentimiento';
  assert (app.fn_crear_pendiente(e, 'material_osteosintesis')).tipo = 'material_osteosintesis';
  -- Envío a otra unidad: su hoja es la 4-30-8.
  perform app.fn_emitir_formato(e, 'referencia', '{"motivo": 6, "prioridad": "ordinario"}',
                                (select id from public.pendientes where estancia_id = e and tipo = 'otra_unidad'
                                   and estado = 'abierto'), gen_random_uuid());
  assert (select s.modo from public.pendiente_solicitudes s join public.pendientes x on x.id = s.pendiente_id
           where x.estancia_id = e and x.tipo = 'otra_unidad' and s.deshecha_en is null) = 'impresa';
end $$;

-- ── 4. «Otro» se cierra diciendo cómo ───────────────────────────────────────────
do $$
declare
  e uuid := pg_temp.k('e');
  o1 uuid := (app.fn_crear_pendiente(pg_temp.k('e'), 'otro', 'Hablar con el familiar del material')).id;
  o2 uuid := (app.fn_crear_pendiente(pg_temp.k('e'), 'otro', 'Pedir silla de ruedas')).id;
  r jsonb;
begin
  perform pg_temp.guardar('o2', o2);
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o1)) like '22023:%nota%';
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L, %L)', o1, '   ')) like '22023:%';
  assert (pg_temp.p(o1)).estado = 'abierto';
  r := app.fn_resolver_pendiente(o1, 'Se habló con el familiar');
  assert r #>> '{pendiente,cierre_nota}' = 'Se habló con el familiar';
  -- Con foto: el documento queda ligado al pendiente.
  r := app.fn_reservar_adjunto(e, 'documento', 'application/pdf', 1000, p_titulo => 'Evidencia', p_pendiente => o2);
  perform pg_temp.guardar('foto', (r ->> 'archivo_id')::uuid);
  perform pg_temp.subir(pg_temp.k('foto'));
  -- Sin confirmar la subida no cuenta.
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', o2)) like '22023:%';
end $$;
reset role;
set local role service_role;
select app.fn_confirmar_archivo(pg_temp.k('foto'), sha256('pdf sintético')) is not null;
reset role;
set local role authenticated;
do $$
begin
  assert (app.fn_resolver_pendiente(pg_temp.k('o2')) #>> '{pendiente,estado}') = 'resuelto', 'la foto basta';
end $$;

-- ── 5. Médico de base: no completa (ni por la base); sí agrega y asigna ───────────
select pg_temp.como('00000000-0000-0000-0000-0000000401d3');
do $$
declare
  e uuid := pg_temp.k('e');
  p uuid := (app.fn_pedir_pendiente(pg_temp.k('e'), 'ecg') ->> 'pendiente_id')::uuid;
  c uuid;
  r jsonb;
begin
  perform pg_temp.guardar('ecg', p);
  assert pg_temp.error_de(format('select app.fn_resolver_pendiente(%L)', p)) like '42501:%médicos de base%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', p, 'no_aplica', 'Ya no aplica'))
    like '42501:%';
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)', p)) like '42501:%';
  assert pg_temp.error_de(format($q$select app.fn_emitir_formato(%L, 'servicios', '{"para": "Cardiología"}', %L, %L)$q$,
                                 e, p, gen_random_uuid())) like '42501:%', 'ni imprime ligado al pendiente';
  -- Sin pendiente sí imprime (Formatos de la ficha).
  assert (app.fn_emitir_formato(e, 'servicios', '{"para": "Cardiología"}', null, gen_random_uuid())).id is not null;
  assert (pg_temp.sol(p)).id is null and (pg_temp.p(p)).estado = 'abierto';
  -- Asigna a un residente (y lo cambia); no a un médico de base ni a la vecina.
  c := gen_random_uuid();
  r := app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000401c2', c);
  assert r ->> 'asignada_a' = '00000000-0000-0000-0000-0000000401c2', r::text;
  assert (app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000401c2', c) ->> 'repetida')::boolean;
  assert (select origen from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null) = 'medico_base';
  assert pg_temp.error_de(format('select app.fn_asignar_pendiente(%L, %L)', p, '00000000-0000-0000-0000-0000000401c3'))
    like '22023:%';
  assert pg_temp.error_de(format('select app.fn_asignar_pendiente(%L, %L)', p, '00000000-0000-0000-0000-0000000401c9'))
    like '22023:%';
  r := app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000401c1');
  assert (select asignada_a from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null)
       = '00000000-0000-0000-0000-0000000401c1';
  assert (select count(*) from public.pendiente_asignaciones where pendiente_id = p) = 2, 'la anterior se retira';
  -- Ve el censo completo con sus solicitudes.
  assert jsonb_array_length(app.solicitudes_de_pendientes()) >= 1;
  -- Pero si él ingresa al paciente, en esa primera hora anota lo que ya trae (es el ingreso).
  c := pg_temp.ingresar('Ingresado por la base', '4010000009');
  r := app.fn_resolver_pendiente((select id from public.pendientes where estancia_id = c
                                    and tipo = 'labs_prequirurgicos' and estado = 'abierto'));
  assert (r ->> 'avanzo')::boolean, r::text;
end $$;

-- El residente asignado sí lo completa; un residente no asigna.
select pg_temp.como('00000000-0000-0000-0000-0000000401d1');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_asignar_pendiente(%L, %L)', pg_temp.k('ecg'),
                                 '00000000-0000-0000-0000-0000000401c2')) like '42501:%';
  assert (app.fn_pendiente_solicitar(pg_temp.k('ecg')) #>> '{solicitud,modo}') = 'sin_imprimir';
end $$;

-- ── 6. El jefe: asigna y dirige; completar es secundario pero puede ───────────────
select pg_temp.como('00000000-0000-0000-0000-0000000401f1');
do $$
declare
  p uuid := (select id from public.pendientes where estancia_id = pg_temp.k('e') and tipo = 'consentimiento'
               and estado = 'abierto');
  r jsonb;
  pr uuid;
begin
  assert app.es_jefe();
  r := app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000401c2');
  assert (select origen from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null) = 'jefe';
  -- «A quien lo tome»: retira la asignación.
  r := app.fn_asignar_pendiente(p, null);
  assert not exists (select from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null);
  -- Un prioritario se dirige con su operación (avisos y rondas de 0380).
  pr := (app.fn_prioridad_marcar(p) ->> 'prioridad_id')::uuid;
  r := app.fn_asignar_pendiente(p, '00000000-0000-0000-0000-0000000401c1');
  assert (r ->> 'prioritario')::boolean, r::text;
  assert (select asignada_a from public.pendiente_asignaciones where pendiente_id = p and retirada_en is null)
       = '00000000-0000-0000-0000-0000000401c1';
  perform pg_temp.guardar('consent', p);
  -- Puede completar (es administrador).
  perform app.fn_pendiente_solicitar(p);
  assert (pg_temp.sol(p)).registrada_por = '00000000-0000-0000-0000-0000000401e1';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000401d3');
do $$
begin
  assert pg_temp.error_de(format('select app.fn_asignar_pendiente(%L, %L)', pg_temp.k('consent'),
                                 '00000000-0000-0000-0000-0000000401c2')) like '42501:%prioritario%';
end $$;

-- ── 7. La unidad vecina no ve ni toca nada ──────────────────────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000401d9');
do $$
begin
  assert (select count(*) from public.pendiente_solicitudes) = 0, 'no ve las solicitudes de A';
  assert app.solicitudes_de_pendientes() = '[]'::jsonb;
  assert pg_temp.error_de(format('select app.fn_pendiente_solicitar(%L)', pg_temp.k('tr'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_deshacer_pendiente(%L)', pg_temp.k('rx2'))) like 'P0002:%';
  assert pg_temp.error_de(format('select app.fn_asignar_pendiente(%L, %L)', pg_temp.k('ecg'),
                                 '00000000-0000-0000-0000-0000000401c9')) like '42501:%';
  assert pg_temp.error_de(format('select app.fn_decidir_pendiente(%L, %L, %L)', pg_temp.k('rx2'), 'hecho', 'x'))
    like 'P0002:%';
  assert pg_temp.error_de(format($q$select app.fn_emitir_formato(%L, 'estudios', '{"rayos": {"regiones": ["huesos"]}}', %L, %L)$q$,
                                 pg_temp.k('e'), pg_temp.k('rx2'), gen_random_uuid())) like 'P0002:%';
  -- Ni escribe directo.
  assert pg_temp.error_de(format($q$insert into public.pendiente_solicitudes (unidad_id, servicio_id, pendiente_id,
           estancia_id, modo, registrada_por) values ('00000000-0000-0000-0000-0000000401a2',
           '00000000-0000-0000-0000-0000000401b2', %L, %L, 'sin_imprimir', '00000000-0000-0000-0000-0000000401c9')$q$,
           pg_temp.k('tr'), pg_temp.k('e'))) like '42501:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000401d1');
do $$
begin
  assert pg_temp.error_de(format('update public.pendiente_solicitudes set deshecha_en = now() where pendiente_id = %L',
                                 pg_temp.k('rx2'))) like '42501:%';
  assert pg_temp.error_de(format('delete from public.pendiente_solicitudes where pendiente_id = %L',
                                 pg_temp.k('rx2'))) like '42501:%';
end $$;
reset role;
-- Ni el dueño reescribe una solicitud: solo se deshace una vez.
do $$
begin
  assert pg_temp.error_de(format('update public.pendiente_solicitudes set folio = 99 where pendiente_id = %L',
                                 pg_temp.k('rx2'))) like 'P0001:%';
end $$;

rollback;
