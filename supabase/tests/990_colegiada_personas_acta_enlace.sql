-- Pruebas de 0990–0993 (Quirófano, etapa 4, E4C: personas de la colegiada, acta y enlace público).
-- Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión) y Cirugía A (b3, otro servicio inquilino).
--   B (a2): Ortopedia B (b2, anfitrión), la vecina.
-- Sesiones: jefe del anfitrión (f1, moderador de fábrica), jefa de Cirugía A (f3, jefa de otro
-- servicio), moderador nombrado sin jefatura (c7/f7), médico de base (d5), médico y asistente de la
-- colegiada (dm, da: los da de alta esta prueba), proveedor (db), sin sesión; en B, su jefe (f2,
-- moderador de B). El enlace público: anónimo (service_role) con enlace válido, viejo y ajeno.
-- 0. Forma: RLS forzada sin lectura directa, privilegios, firmas sin unidad ni servicio.
-- 1. Personas: alta en bloque sobre Acceso, ficha, servicio del hospital (el médico de la colegiada
--    carga lo de su servicio), guardar, quitar, moderadores, destinatarios, buscadores CIE.
-- 2. Acta: nace sola al cerrar (congelada), anexo con los cambios posteriores, foto.
-- 3. Enlace público: antes del cierre nada; después lo publicado y nada más; cambiar, apagar,
--    caducar; freno; solo service_role.
-- 4. La vecina no ve ni toca nada de A (lectura y cada función con ids de A).
-- Ninguna prueba depende de la hora del día.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.error_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlstate;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.mensaje_de(consulta text) returns text
language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    return sqlerrm;
  end;
  raise exception 'Debió fallar: %', consulta;
end $$;
create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000000990' || n)::uuid $$;
create or replace function pg_temp.hx(n text) returns text
language sql immutable as $$ select encode(sha256(convert_to('huella-990-' || n, 'UTF8')), 'hex') $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', '', true)
$$;
create or replace function pg_temp.cuenta(usuario uuid) returns void
language sql as $$
  select set_config('request.jwt.claim.sub', usuario::text, true),
         set_config('request.jwt.claims', format('{"session_id": "%s"}', gen_random_uuid()), true)
$$;
create or replace function pg_temp.sesion(via text, quien text) returns void
language plpgsql as $$
begin
  if quien is null then
    perform pg_temp.como(null);
  elsif via = 'cuenta' then
    perform pg_temp.cuenta(pg_temp.u(quien));
  else
    perform pg_temp.como(pg_temp.u(quien));
  end if;
end $$;
create temp table ids (k text primary key, v uuid);
create or replace function pg_temp.id(k text) returns uuid language sql stable as $$ select v from ids where ids.k = id.k $$;
create or replace function pg_temp.en(unidad text, fecha date, minuto integer) returns timestamptz
language sql stable security definer as $$ select app.instante_en_unidad(pg_temp.u(unidad), fecha, minuto) $$;
create or replace function pg_temp.sh(unidad text, abreviatura text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h
   where h.unidad_id = pg_temp.u(unidad) and h.abreviatura = sh.abreviatura and h.quitado_en is null
$$;
create or replace function pg_temp.sh_argus(servicio text) returns uuid
language sql stable security definer as $$
  select h.id from public.servicios_hospital h where h.servicio_argus_id = pg_temp.u(servicio) and h.quitado_en is null
$$;
-- sha256 del token, como lo calcula el servidor.
create or replace function pg_temp.hash(token text) returns bytea
language sql immutable as $$ select sha256(convert_to(token, 'UTF8')) $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'America/Mexico_City'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f3', 'f7']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d5', 'db', 'dd', 'de']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e3'), pg_temp.u('a1'), pg_temp.u('b3'), 'jefe', 'Jefa Cirugía A', pg_temp.u('f3')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Base Cinco', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), '99000005'),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '99000007');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d5'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c5'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values (pg_temp.u('a2'), pg_temp.u('b2'));
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on ids to authenticated;

-- ── 0. Forma y privilegios ──────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['public.colegiada_personas', 'public.colegiada_actas', 'privado.colegiada_enlaces'] loop
    assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t;
    foreach f in array array['INSERT', 'UPDATE', 'DELETE'] loop
      assert not has_table_privilege('authenticated', t, f), t || ' ' || f;
      assert not has_table_privilege('anon', t, f), t || ' ' || f;
      assert not has_table_privilege('service_role', t, f), t || ' ' || f;
    end loop;
    assert not has_table_privilege('anon', t, 'SELECT'), t;
    assert not has_table_privilege('service_role', t, 'SELECT'), t;
  end loop;
  -- Lectura directa: solo el moderador de la unidad (los demás, por funciones). El enlace, nadie.
  foreach t in array array['public.colegiada_personas', 'public.colegiada_actas'] loop
    assert has_table_privilege('authenticated', t, 'SELECT'), t;
    assert (select bool_and(polcmd = 'r' and pg_get_expr(polqual, polrelid) like '%unidad_quirofano()%'
                            and pg_get_expr(polqual, polrelid) like '%es_moderador()%')
              from pg_policy where polrelid = t::regclass), t;
  end loop;
  assert not has_table_privilege('authenticated', 'privado.colegiada_enlaces', 'SELECT');
  assert not exists (select from pg_policy where polrelid = 'privado.colegiada_enlaces'::regclass);
  assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = 'public.colegiada_personas'::regclass);
  assert exists (select from pg_trigger where tgname = 'auditar' and tgrelid = 'public.colegiada_actas'::regclass);
  foreach f in array array['app.directorio_colegiada()', 'app.fn_agregar_personas_colegiada(jsonb)',
                           'app.fn_guardar_persona_colegiada(uuid, jsonb, integer, jsonb, uuid)',
                           'app.fn_quitar_persona_colegiada(uuid)', 'app.actas_colegiada()',
                           'app.acta_colegiada(uuid, text)', 'app.fn_generar_anexo(uuid, uuid)',
                           'app.fn_reservar_foto_acta(uuid, text, bigint, jsonb)', 'app.fn_poner_foto_acta(uuid, uuid, jsonb, uuid)',
                           'app.fn_quitar_foto_acta(uuid, jsonb, uuid)', 'app.foto_acta(uuid)', 'app.enlace_publico_de(uuid)',
                           'app.fn_enlace_publico(text, uuid, uuid, bytea, integer, jsonb, uuid)',
                           'app.fn_enlace_envio_automatico(boolean)'] loop
    assert has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
    assert (select prosecdef and proconfig is not null from pg_proc where oid = f::regprocedure), f;
  end loop;
  -- La página pública: solo el servidor con la clave.
  assert has_function_privilege('service_role', 'app.programacion_publica(bytea, text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.programacion_publica(bytea, text)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.programacion_publica(bytea, text)', 'EXECUTE');
  -- Internas: nadie.
  foreach f in array array['app.colegiada_servicio_de_persona(uuid, uuid)', 'app.personas_de_servicio_hospital(uuid, uuid)',
                           'app.colegiada_destinatarios_enlace(uuid)', 'app.colegiada_tablero_semana(uuid, date, date, timestamptz)',
                           'app.colegiada_acta_datos(uuid)', 'app.colegiada_clave_publica(bytea, uuid)',
                           'app.colegiada_cambios_posteriores(uuid, uuid, timestamptz, timestamptz)',
                           'app.colegiada_generar_acta(colegiada_ciclos)'] loop
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), f;
    assert not has_function_privilege('anon', f, 'EXECUTE'), f;
    assert not has_function_privilege('service_role', f, 'EXECUTE'), f;
  end loop;
  -- Ninguna función de la sesión recibe la unidad ni el servicio.
  assert not exists (select from pg_proc p
                      where p.pronamespace = 'app'::regnamespace
                        and p.proname in ('directorio_colegiada', 'fn_agregar_personas_colegiada',
                                          'fn_guardar_persona_colegiada', 'fn_quitar_persona_colegiada',
                                          'actas_colegiada', 'acta_colegiada', 'fn_generar_anexo',
                                          'fn_reservar_foto_acta', 'fn_poner_foto_acta', 'fn_quitar_foto_acta',
                                          'foto_acta', 'enlace_publico_de', 'fn_enlace_publico',
                                          'fn_enlace_envio_automatico', 'programacion_publica')
                        and exists (select from unnest(p.proargnames) a
                                     where a in ('p_unidad', 'p_servicio', 'p_anfitrion', 'p_servicio_id')));
end $$;

-- ── 1. Personas ─────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_estrenar_quirofano();
  perform pg_temp.cuenta(pg_temp.u('f2'));
  perform app.fn_estrenar_quirofano();
end $$;
reset role;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));

set local role authenticated;
do $$
declare
  r record;
  c text;
  d jsonb;
  p jsonb;
  v integer;
begin
  -- Solo el moderador administra el directorio.
  for r in select * from (values ('cuenta', 'f3'), ('como', 'd5'), ('como', 'db'), ('como', null)) x (via, quien) loop
    perform pg_temp.sesion(r.via, r.quien);
    foreach c in array array[
        'select app.directorio_colegiada()',
        format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Nadie Nadie",
                 "servicio_hospital_id": "%s", "huella": "%s"}]')$q$, gen_random_uuid(), pg_temp.sh('a1', 'URO'), pg_temp.hx('x')),
        format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "x"}', null)$q$, pg_temp.u('e1')),
        format('select app.fn_quitar_persona_colegiada(%L)', pg_temp.u('c7'))] loop
      assert pg_temp.error_de(c) = '42501', format('%s: %s', coalesce(r.quien, 'sin sesión'), c);
    end loop;
  end loop;

  perform pg_temp.cuenta(pg_temp.u('f1'));
  d := app.directorio_colegiada();
  assert (d ->> 'estrenado')::boolean, d::text;
  -- Los dos moderadores ya están en la lista (sin ficha); nadie más.
  assert jsonb_array_length(d -> 'personas') = 2, d::text;
  assert (select bool_and(x ->> 'papel' = 'moderador' and not (x ->> 'con_ficha')::boolean)
            from jsonb_array_elements(d -> 'personas') x), d::text;
  assert d -> 'personas' -> 0 ->> 'nombre' = 'Jefe Ortopedia A' and (d -> 'personas' -> 0 ->> 'de_fabrica')::boolean, d::text;
  -- El servicio que se adivina para el moderador: el de su servicio de Argus.
  assert (select x ->> 'servicio_hospital_id' from jsonb_array_elements(d -> 'personas') x
           where x ->> 'personal_id' = pg_temp.u('e1')::text) = pg_temp.sh('a1', 'TyO')::text, d::text;
  assert (select count(*) from jsonb_array_elements(d -> 'servicios') x where x ->> 'abreviatura' = 'ALM'
             and not (x ->> 'opera')::boolean) = 1, 'Almacén solo asiste';

  -- Validaciones (antes de crear a nadie).
  assert pg_temp.mensaje_de(format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Mario Cocom Ek",
           "servicio_hospital_id": "%s", "papel": "medico", "huella": "%s"}]')$q$,
           pg_temp.u('59'), pg_temp.sh('a1', 'ALM'), pg_temp.hx('9')))
         = 'Persona 1: Almacén solo asiste: no tiene médicos que programen';
  assert pg_temp.mensaje_de(format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Ana Chablé Pech",
           "servicio_hospital_id": "%s", "correo": "no-es-correo", "huella": "%s"}]')$q$,
           pg_temp.u('59'), pg_temp.sh('a1', 'URO'), pg_temp.hx('9')))
         = 'Persona 1: el correo no es válido';
  assert pg_temp.mensaje_de(format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Ana Chablé Pech",
           "servicio_hospital_id": "%s", "huella": "%s"}]')$q$,
           pg_temp.u('59'), pg_temp.sh('a2', 'URO'), pg_temp.hx('9')))
         = 'Persona 1: elige su servicio del hospital', 'un servicio de la vecina no existe aquí';
  assert pg_temp.error_de(format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Ana Chablé Pech",
           "servicio_hospital_id": "%s", "huella": "corta"}]')$q$, pg_temp.u('59'), pg_temp.sh('a1', 'URO'))) = '22023';
  assert pg_temp.error_de($q$select app.fn_agregar_personas_colegiada('[]')$q$) = '22023';

  -- Alta: médica de Urología (programa) y asistente de Almacén; papel de fábrica según el servicio.
  p := app.fn_agregar_personas_colegiada(jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('51'), 'nombre', 'Dra. Ana Chablé Pech', 'cargo', 'Jefa de Urología',
                       'servicio_hospital_id', pg_temp.sh('a1', 'URO'), 'correo', 'Ana.Chable@Ejemplo.mx',
                       'telegram', 'anachable', 'huella', pg_temp.hx('1')),
    jsonb_build_object('referencia', pg_temp.u('52'), 'nombre', 'Mario Cocom Ek', 'cargo', 'Auxiliar de Almacén',
                       'servicio_hospital_id', pg_temp.sh('a1', 'ALM'), 'huella', pg_temp.hx('2'))));
  assert jsonb_array_length(p) = 2 and not (p -> 0 ->> 'ya_existia')::boolean and p -> 0 ->> 'vence_en' is not null, p::text;
  insert into ids values ('pm', (p -> 0 ->> 'personal_id')::uuid), ('pa', (p -> 1 ->> 'personal_id')::uuid);
  -- Idempotente por referencia: la misma lista no duplica a nadie.
  p := app.fn_agregar_personas_colegiada(jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('51'), 'nombre', 'Dra. Ana Chablé Pech',
                       'servicio_hospital_id', pg_temp.sh('a1', 'URO'), 'huella', pg_temp.hx('3'))));
  assert (p -> 0 ->> 'ya_existia')::boolean and p -> 0 ->> 'personal_id' = pg_temp.id('pm')::text, p::text;

  d := app.directorio_colegiada();
  assert jsonb_array_length(d -> 'personas') = 4, d::text;
  select x into p from jsonb_array_elements(d -> 'personas') x where x ->> 'personal_id' = pg_temp.id('pm')::text;
  assert p ->> 'papel' = 'medico' and p ->> 'cargo' = 'Jefa de Urología' and p ->> 'correo' = 'ana.chable@ejemplo.mx'
     and p ->> 'telegram' = '@anachable' and p ->> 'envio' = 'ambos' and p ->> 'ficha_id' = pg_temp.u('51')::text
     and p ->> 'servicio_hospital_id' = pg_temp.sh('a1', 'URO')::text
     and p -> 'acceso' ->> 'estado' = 'falta_pin', p::text;
  select x into p from jsonb_array_elements(d -> 'personas') x where x ->> 'personal_id' = pg_temp.id('pa')::text;
  assert p ->> 'papel' = 'asistente' and p ->> 'envio' = 'ninguno', p::text;
end $$;
reset role;
do $$
begin
  -- Acceso: personas del anfitrión, de la colegiada, con su servicio de origen = el del hospital.
  assert (select format('%s %s %s', p.tipo, p.servicio_id = pg_temp.u('b1'), c.servicio_origen_nombre)
            from public.personal p join public.colegiada_miembros c on c.personal_id = p.id
           where p.id = pg_temp.id('pm')) = 'colegiada_medico t Urología';
  assert (select c.referencia_externa from public.colegiada_miembros c where c.personal_id = pg_temp.id('pa'))
         = pg_temp.u('52')::text;
  -- Costuras: el servicio del hospital de la persona y cuántas tiene cada servicio.
  assert app.colegiada_servicio_de_persona(pg_temp.u('a1'), pg_temp.id('pm')) = pg_temp.sh('a1', 'URO');
  assert app.colegiada_servicio_de_persona(pg_temp.u('a2'), pg_temp.id('pm')) is null, 'otra unidad';
  assert app.personas_de_servicio_hospital(pg_temp.u('a1'), pg_temp.sh('a1', 'URO')) = 1;
  assert app.personas_de_servicio_hospital(pg_temp.u('a2'), pg_temp.sh('a1', 'URO')) = 0;
  -- Sus sesiones de la colegiada.
  insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                           nombre_fijo, compartida, origen, recordado) values
    (pg_temp.u('dd'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.id('pm'), true, false, 'pin', true),
    (pg_temp.u('de'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.id('pa'), true, false, 'pin', true);
  assert (select bool_and(ambito = 'colegiada') from public.sesiones_dispositivo
           where id in (pg_temp.u('dd'), pg_temp.u('de')));
end $$;

set local role authenticated;
do $$
declare
  e jsonb;
  p jsonb;
  v integer;
  c text;
  r record;
begin
  -- El médico de la colegiada ya trae su servicio (Q4A le daba nulo: solo veía).
  perform pg_temp.como(pg_temp.u('dd'));
  e := app.estado_colegiada();
  assert e ->> 'grupo' = 'colegiada_medico' and e ->> 'servicio_hospital_id' = pg_temp.sh('a1', 'URO')::text, e::text;
  -- La asistente: servicio que solo asiste → sin servicio que programe.
  perform pg_temp.como(pg_temp.u('de'));
  e := app.estado_colegiada();
  assert e ->> 'servicio_hospital_id' is null, e::text;
  -- La gente de la colegiada tampoco administra el directorio.
  foreach c in array array['select app.directorio_colegiada()',
                           format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "x"}', null)$q$, pg_temp.id('pa'))] loop
    perform pg_temp.como(pg_temp.u('dd'));
    assert pg_temp.error_de(c) = '42501', c;
    perform pg_temp.como(pg_temp.u('de'));
    assert pg_temp.error_de(c) = '42501', c;
  end loop;

  -- Guardar (moderador nombrado sin jefatura).
  perform pg_temp.cuenta(pg_temp.u('f7'));
  p := app.fn_guardar_persona_colegiada(pg_temp.id('pa'), '{"cargo": "Jefe de Almacén", "correo": "mario@ejemplo.mx", "envio": "correo"}', null);
  assert p ->> 'cargo' = 'Jefe de Almacén' and p ->> 'envio' = 'correo' and (p ->> 'version')::int = 2, p::text;
  v := (p ->> 'version')::int;
  assert pg_temp.error_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "Otro"}', %s)$q$,
                                 pg_temp.id('pa'), v - 1)) = 'PT409';
  -- Un servicio que solo asiste no tiene médicos que programen.
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"papel": "medico"}', null)$q$, pg_temp.id('pa')))
         = 'Almacén solo asiste: no tiene médicos que programen';
  -- Cambiarlo a Cirugía general y a médico: también en Acceso (grupo y servicio de origen).
  p := app.fn_guardar_persona_colegiada(pg_temp.id('pa'), jsonb_build_object('papel', 'medico',
         'servicio_hospital_id', pg_temp.sh('a1', 'CG'), 'nombre', 'Mario Cocom Ek Pat'), v);
  assert p ->> 'papel' = 'medico' and p ->> 'nombre' = 'Mario Cocom Ek Pat', p::text;
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"telegram": "@a"}', null)$q$, pg_temp.id('pa')))
         = 'el usuario de Telegram lleva de 5 a 32 letras, números o _';
  assert pg_temp.error_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"envio": "fax"}', null)$q$, pg_temp.id('pa'))) = '22023';
  -- Ficha del moderador nombrado (sin ficha aún): se crea al guardar.
  p := app.fn_guardar_persona_colegiada(pg_temp.u('c7'), '{"cargo": "Jefe de Quirófano", "envio": "telegram", "telegram": "@moderador7"}', null);
  -- Sin decir servicio: el de su servicio de Argus (Cirugía A).
  assert p ->> 'papel' = 'moderador' and (p ->> 'con_ficha')::boolean
     and p ->> 'servicio_hospital_id' = pg_temp.sh_argus('b3')::text, p::text;
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"papel": "asistente"}', null)$q$, pg_temp.u('c7')))
         = 'El papel es médico o asistente';
  assert pg_temp.mensaje_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"nombre": "Otro Nombre"}', null)$q$, pg_temp.u('c7')))
         = 'El nombre de un moderador se cambia en su cuenta';
  -- Alguien que no es de la colegiada ni modera (médico de base, jefa de otro servicio): no existe.
  assert pg_temp.error_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "x"}', null)$q$, pg_temp.u('c5'))) = 'P0002';
  assert pg_temp.error_de(format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "x"}', null)$q$, pg_temp.u('e3'))) = 'P0002';
  -- Quitar: a los moderadores no.
  assert pg_temp.mensaje_de(format('select app.fn_quitar_persona_colegiada(%L)', pg_temp.u('e1')))
         = 'El jefe dueño de la plataforma no se quita';
  assert pg_temp.mensaje_de(format('select app.fn_quitar_persona_colegiada(%L)', pg_temp.u('c7')))
         = 'Es moderador: primero quítalo de los moderadores';
end $$;
reset role;
do $$
declare
  d jsonb;
begin
  assert (select format('%s %s', p.tipo, c.servicio_origen_nombre) from public.personal p
            join public.colegiada_miembros c on c.personal_id = p.id where p.id = pg_temp.id('pa'))
         = 'colegiada_medico Cirugía general';
  assert app.personas_de_servicio_hospital(pg_temp.u('a1'), pg_temp.sh('a1', 'ALM')) = 0;
  -- Destinatarios del enlace: la médica (ambos), Mario (correo) y el moderador (Telegram).
  d := app.colegiada_destinatarios_enlace(pg_temp.u('a1'));
  assert jsonb_array_length(d) = 3, d::text;
  assert app.colegiada_destinatarios_enlace(pg_temp.u('a2')) = '[]';
  -- La bitácora no guarda el correo en claro.
  assert exists (select from auditoria.cambios a where a.tabla like '%colegiada_personas');
  assert not exists (select from auditoria.cambios a where a.tabla like '%colegiada_personas'
                      and a::text like '%ejemplo.mx%');
  -- Nadie escribe directo; lee directo solo el moderador, lo de su unidad.
  set local role authenticated;
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('update public.colegiada_personas set cargo = %L', 'x')) = '42501';
  assert (select count(*) from public.colegiada_personas) = 3;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert (select count(*) from public.colegiada_personas) = 0, 'jefa de otro servicio';
  perform pg_temp.como(pg_temp.u('dd'));
  assert (select count(*) from public.colegiada_personas) = 0, 'la colegiada';
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.colegiada_personas) = 0, 'la vecina';
  reset role;
end $$;

-- Quien se dio de alta en la pantalla de Acceso (sin ficha): su servicio de origen, si coincide con
-- un servicio vivo del hospital, le da el suyo (puede cargar); sin coincidencia, nulo (solo ve).
set local role authenticated;
do $$
declare
  p jsonb;
  d jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_alta_colegiada_en_bloque(jsonb_build_array(
    jsonb_build_object('referencia', pg_temp.u('53'), 'nombre', 'Dra. Rosa Uc Tun', 'grupo', 'colegiada_medico',
                       'servicio_origen_nombre', 'ginecologia y obstetricia', 'huella', pg_temp.hx('53')),
    jsonb_build_object('referencia', pg_temp.u('54'), 'nombre', 'Dr. Raúl Poot May', 'grupo', 'colegiada_medico',
                       'servicio_origen_nombre', 'Servicio que no existe', 'huella', pg_temp.hx('54'))));
  d := app.directorio_colegiada();
  select x into p from jsonb_array_elements(d -> 'personas') x where x ->> 'nombre' = 'Dra. Rosa Uc Tun';
  assert not (p ->> 'con_ficha')::boolean and p ->> 'servicio_hospital_id' = pg_temp.sh('a1', 'GyO')::text, p::text;
  insert into ids select 'pr', (p ->> 'personal_id')::uuid;
  select x into p from jsonb_array_elements(d -> 'personas') x where x ->> 'nombre' = 'Dr. Raúl Poot May';
  insert into ids select 'pp', (p ->> 'personal_id')::uuid;
end $$;
reset role;
do $$
begin
  assert app.colegiada_servicio_de_persona(pg_temp.u('a1'), pg_temp.id('pr')) = pg_temp.sh('a1', 'GyO');
  assert app.colegiada_servicio_de_persona(pg_temp.u('a1'), pg_temp.id('pp')) is null;
  assert app.colegiada_servicio_de_persona(pg_temp.u('a2'), pg_temp.id('pr')) is null, 'otra unidad';
  -- Sin ficha no cuenta para el servicio ni recibe el enlace.
  assert app.personas_de_servicio_hospital(pg_temp.u('a1'), pg_temp.sh('a1', 'GyO')) = 0;
  assert jsonb_array_length(app.colegiada_destinatarios_enlace(pg_temp.u('a1'))) = 3;
end $$;

-- ── 2. Acta ─────────────────────────────────────────────────────────────────────────────────────
-- Una sala, un ciclo abierto ahora y dos propuestas de otros servicios en sus días; una en B.
set local role authenticated;
do $$
declare
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  insert into ids values ('sa', app.fn_guardar_sala(null, '{"nombre": "Sala Colegiada A"}', null));
  c := app.fn_abrir_ciclo(null);
  insert into ids values ('ca', (c ->> 'id')::uuid);
  perform pg_temp.cuenta(pg_temp.u('f2'));
  insert into ids values ('sb', app.fn_guardar_sala(null, '{"nombre": "Sala Colegiada B"}', null));
  c := app.fn_abrir_ciclo(null);
  insert into ids values ('cb', (c ->> 'id')::uuid);
end $$;
reset role;
-- Sin depender de la hora: «Abrir la carga ahora» abre el ciclo cuya hora límite aún no pasa, y la
-- junta de fábrica es el jueves de 12:00 a 15:00 (hora de cada unidad: A en Ciudad de México, B en
-- Tijuana). Un jueves entre esas horas el ciclo nacía ya «en sesión» y no se podía iniciar la junta
-- (falló en CI el jueves 17-dic-2026 a las 12:19 de Mérida). Ambos quedan en la carga alrededor de now().
update public.colegiada_ciclos
   set carga_desde = least(carga_desde, now() - interval '1 hour'), junta_en = now() + interval '1 hour',
       limite_en = now() + interval '4 hours'
 where id in (pg_temp.id('ca'), pg_temp.id('cb'));
do $$
begin
  assert (select bool_and(app.fase_ciclo(carga_desde, junta_en, limite_en, cerrada_en, false, now()) = 'carga')
            from public.colegiada_ciclos where id in (pg_temp.id('ca'), pg_temp.id('cb')));
end $$;
do $$
declare
  x record;
  l date;
begin
  for x in select * from (values ('11', '21', 'a1', 'b1', 'sa', 'ca', 1, 'URO', '12345678903', 'N60', '81.54'),
                                 ('12', '22', 'a1', 'b1', 'sa', 'ca', 2, 'GyO', '22345678902', null, null),
                                 ('14', '24', 'a2', 'b2', 'sb', 'cb', 1, 'URO', '32345678901', null, null))
                    v (k, p, un, sv, sala, ciclo, dia, ab, nss, cie10, cie9) loop
    l := (select lower(rango) from public.colegiada_ciclos where id = pg_temp.id(x.ciclo));
    insert into public.cirugias_otros_servicios (id, unidad_id, servicio_id, servicio_hospital_id, paciente_nombre, nss,
                                                 agregado, edad, diagnostico_texto, procedimiento_texto, cirujano_nombre,
                                                 sangre_paquetes, sangre_tipo, procedimiento_cie9)
    values (pg_temp.u(x.k), pg_temp.u(x.un), pg_temp.u(x.sv), pg_temp.sh(x.un, x.ab), 'Paciente Prueba ' || x.k, x.nss,
            '1M1990OR', 60, 'Diagnóstico ' || x.k, 'Operación ' || x.k, 'Dr. Cirujano ' || x.k, 2, 'O-', x.cie9);
    insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
                                                 inicio, fin, cirugia_otro_id, estado)
    values (pg_temp.u(x.p), pg_temp.u(x.un), pg_temp.u(x.sv), pg_temp.sh(x.un, x.ab), pg_temp.id(x.sala), l + x.dia,
            'matutino', pg_temp.en(x.un, l + x.dia, 540), pg_temp.en(x.un, l + x.dia, 600), pg_temp.u(x.k), 'propuesta');
  end loop;
end $$;

set local role authenticated;
do $$
declare
  e jsonb;
  c jsonb;
  t text := 'token-de-prueba-990-a';
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- El enlace se puede crear antes del cierre (no muestra nada hasta cerrar).
  e := app.fn_enlace_publico('crear', pg_temp.id('ca'), pg_temp.u('71'), pg_temp.hash(t), 7);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('71')::text and not (e ->> 'cerrada')::boolean
     and (e ->> 'envio_automatico')::boolean and (e ->> 'destinatarios')::int = 3, e::text;
  -- «Crear» otra vez devuelve el mismo (uno vigente por colegiada).
  e := app.fn_enlace_publico('crear', pg_temp.id('ca'), pg_temp.u('79'), pg_temp.hash('otro'), 7);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('71')::text, e::text;
  assert pg_temp.error_de(format('select app.fn_enlace_publico(%L, %L, %L, %L, 7)', 'borrar', pg_temp.id('ca'),
                                 gen_random_uuid(), pg_temp.hash('x'))) = '22023';
  assert pg_temp.error_de(format('select app.fn_enlace_publico(%L, %L, null, null, null)', 'cambiar', pg_temp.id('ca'))) = '22023';
  -- Sin cerrar no hay acta ni anexo.
  assert (app.actas_colegiada() -> 'actas') = '[]';
  assert pg_temp.mensaje_de(format('select app.fn_generar_anexo(%L, null)', pg_temp.id('ca')))
         = 'La colegiada aún no se cierra: todavía no hay anexo';
  -- Solo el moderador genera el enlace y el anexo.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_enlace_publico(%L, %L, %L, %L, 7)', 'crear', pg_temp.id('ca'),
                                 gen_random_uuid(), pg_temp.hash('x'))) = '42501';
  assert pg_temp.error_de(format('select app.enlace_publico_de(%L)', pg_temp.id('ca'))) = '42501';
  assert pg_temp.error_de('select app.fn_enlace_envio_automatico(false)') = '42501';
  perform pg_temp.como(pg_temp.u('dd'));
  assert pg_temp.error_de(format('select app.fn_generar_anexo(%L, null)', pg_temp.id('ca'))) = '42501';
end $$;
reset role;
do $$
begin
  set local role service_role;
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-a'), '198.51.100.7') = '{"estado": "sin_autorizar"}';
  reset role;
end $$;

set local role authenticated;
do $$
declare
  c jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_iniciar_junta(pg_temp.id('ca'), null);
  c := app.fn_cerrar_colegiada(pg_temp.id('ca'), null);
  assert (c ->> 'autorizadas')::int = 2, c::text;
end $$;
reset role;
do $$
declare
  a public.colegiada_actas;
begin
  -- El acta nació sola, congelada, con el tablero ya autorizado.
  select * into a from public.colegiada_actas where ciclo_id = pg_temp.id('ca');
  assert a.tipo = 'acta' and a.unidad_id = pg_temp.u('a1') and a.servicio_id = pg_temp.u('b1')
     and a.generada_por = pg_temp.u('e1'), a::text;
  assert a.numero ~ '^[0-9]{1,2}/[0-9]{4}$', a.numero;
  assert a.contenido ->> 'unidad' = 'Hospital de prueba A' and a.contenido -> 'moderador' ->> 'nombre' = 'Jefe Ortopedia A';
  assert jsonb_array_length(a.contenido -> 'tablero' -> 'cirugias') = 2, a.contenido::text;
  assert (select bool_and(x ->> 'estado' = 'programada') from jsonb_array_elements(a.contenido -> 'tablero' -> 'cirugias') x);
  assert a.contenido -> 'tablero' -> 'cirugias' -> 0 ->> 'paciente' = 'Paciente Prueba 11'
     and a.contenido -> 'tablero' -> 'cirugias' -> 0 -> 'servicio' ->> 'abreviatura' = 'URO'
     and a.contenido -> 'tablero' -> 'cirugias' -> 0 -> 'sangre' ->> 'tipo' = 'O-', a.contenido::text;
  assert a.contenido -> 'junta' ? 'asistentes' and a.contenido -> 'junta' ? 'compromisos', a.contenido::text;
  insert into ids values ('aa', a.id);
  -- Inmutable: ni el dueño de la base lo cambia ni lo borra.
  assert pg_temp.error_de(format('update public.colegiada_actas set contenido = %L where id = %L', '{}', a.id)) = 'P0001';
  assert pg_temp.error_de(format('delete from public.colegiada_actas where id = %L', a.id)) = 'P0001';
  -- La vecina no tiene acta (su ciclo no se cerró).
  assert not exists (select from public.colegiada_actas where unidad_id = pg_temp.u('a2'));
  -- Un cambio posterior al cierre: se mueve una hora la cirugía 22.
  update public.programaciones_quirofano
     set inicio = inicio + interval '1 hour', fin = fin + interval '1 hour', version = version + 1
   where id = pg_temp.u('22');
  insert into public.programacion_cambios (unidad_id, servicio_id, programacion_id, tipo, antes, despues,
                                           tras_cierre_colegiada, motivo, lote, por, en)
  select p.unidad_id, p.servicio_id, p.id, 'movida',
         app.programacion_foto(p) || jsonb_build_object('inicio', p.inicio - interval '1 hour', 'fin', p.fin - interval '1 hour'),
         app.programacion_foto(p), true, 'Acuerdo con el servicio', gen_random_uuid(), pg_temp.u('e1'),
         now() + interval '1 millisecond'
    from public.programaciones_quirofano p where p.id = pg_temp.u('22');
end $$;

set local role authenticated;
do $$
declare
  r record;
  e jsonb;
  a jsonb;
  n jsonb;
  k uuid := gen_random_uuid();
begin
  -- Quién ve las actas: moderadores, jefa de otro servicio, la colegiada.
  for r in select * from (values ('cuenta', 'f1'), ('cuenta', 'f7'), ('cuenta', 'f3'), ('como', 'dd'), ('como', 'de'))
                         x (via, quien) loop
    perform pg_temp.sesion(r.via, r.quien);
    e := app.actas_colegiada();
    assert jsonb_array_length(e -> 'actas') = 1 and e -> 'actas' -> 0 ->> 'id' = pg_temp.id('aa')::text, r.quien || e::text;
    assert (e -> 'actas' -> 0 ->> 'cambios_sin_anexo')::int = 1, e::text;
    a := app.acta_colegiada(pg_temp.id('aa'), 'ver');
    assert a ->> 'numero' = e -> 'actas' -> 0 ->> 'numero', r.quien;
  end loop;
  -- Lectura directa del acta: el moderador de A; nadie más.
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert (select count(*) from public.colegiada_actas) = 1;
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert (select count(*) from public.colegiada_actas) = 0;
  perform pg_temp.cuenta(pg_temp.u('f2'));
  assert (select count(*) from public.colegiada_actas) = 0;
  -- Quién no: médico de base, proveedor, sin sesión.
  for r in select * from (values ('como', 'd5'), ('como', 'db'), ('como', null)) x (via, quien) loop
    perform pg_temp.sesion(r.via, r.quien);
    assert pg_temp.error_de('select app.actas_colegiada()') = '42501', coalesce(r.quien, 'sin sesión');
    assert pg_temp.error_de(format('select app.acta_colegiada(%L, %L)', pg_temp.id('aa'), 'ver')) = '42501';
    assert pg_temp.error_de(format('select app.foto_acta(%L)', pg_temp.id('aa'))) = '42501';
  end loop;

  -- Anexo: los cambios posteriores, congelados; sin cambios nuevos no hay otro.
  perform pg_temp.cuenta(pg_temp.u('f7'));
  n := app.fn_generar_anexo(pg_temp.id('ca'), k);
  assert (n ->> 'nueva')::boolean and n ->> 'numero' like '%-A1', n::text;
  assert app.fn_generar_anexo(pg_temp.id('ca'), k) ->> 'id' = n ->> 'id', 'idempotente por clave';
  assert pg_temp.mensaje_de(format('select app.fn_generar_anexo(%L, null)', pg_temp.id('ca')))
         = 'No hay cambios nuevos después del cierre';
  a := app.acta_colegiada((n ->> 'id')::uuid, 'exportar');
  assert a ->> 'tipo' = 'anexo' and jsonb_array_length(a -> 'contenido' -> 'cambios') = 1
     and a -> 'contenido' -> 'cambios' -> 0 ->> 'tipo' = 'movida'
     and a -> 'contenido' -> 'cambios' -> 0 ->> 'motivo' = 'Acuerdo con el servicio'
     and a -> 'contenido' -> 'cambios' -> 0 -> 'despues' ->> 'sala' = 'Sala Colegiada A'
     and a -> 'contenido' -> 'cambios' -> 0 ->> 'paciente' = 'Paciente Prueba 12', a::text;
  e := app.actas_colegiada();
  assert (e -> 'actas' -> 0 ->> 'cambios_sin_anexo')::int = 0
     and jsonb_array_length(e -> 'actas' -> 0 -> 'anexos') = 1, e::text;

  -- Foto del acta firmada: reservar (moderador), subir (servidor), poner.
  perform pg_temp.cuenta(pg_temp.u('f3'));
  assert pg_temp.error_de(format('select app.fn_reservar_foto_acta(%L, %L, 1000)', pg_temp.id('aa'), 'image/jpeg')) = '42501';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.fn_reservar_foto_acta(%L, %L, 1000)', pg_temp.id('aa'), 'text/plain')) = '22023';
  assert pg_temp.error_de(format('select app.fn_reservar_foto_acta(%L, %L, 1000)', n ->> 'id', 'image/jpeg')) = 'P0002',
         'el anexo no lleva foto';
  e := app.fn_reservar_foto_acta(pg_temp.id('aa'), 'image/jpeg', 120000);
  assert e ->> 'bucket' = 'evidencia' and e ->> 'ruta' like pg_temp.u('b1')::text || '/otro/%', e::text;
  insert into ids values ('fo', (e ->> 'archivo_id')::uuid);
  assert pg_temp.error_de(format('select app.fn_poner_foto_acta(%L, %L)', pg_temp.id('aa'), pg_temp.id('fo'))) = 'P0002',
         'aún no se sube';
end $$;
reset role;
update public.archivos set sha256 = sha256('foto'), subido_en = now() where id = pg_temp.id('fo');
set local role authenticated;
do $$
declare
  e jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  e := app.fn_poner_foto_acta(pg_temp.id('aa'), pg_temp.id('fo'));
  assert e ->> 'por' = 'Jefe Ortopedia A', e::text;
  perform pg_temp.como(pg_temp.u('de'));
  e := app.foto_acta(pg_temp.id('aa'));
  assert e ->> 'bucket' = 'evidencia' and e ->> 'mime' = 'image/jpeg', e::text;
  assert app.actas_colegiada() -> 'actas' -> 0 -> 'foto' ->> 'por' = 'Jefe Ortopedia A';
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_quitar_foto_acta(pg_temp.id('aa'));
  assert app.actas_colegiada() -> 'actas' -> 0 -> 'foto' = 'null';
  assert pg_temp.error_de(format('select app.foto_acta(%L)', pg_temp.id('aa'))) = 'P0002';
  perform app.fn_poner_foto_acta(pg_temp.id('aa'), pg_temp.id('fo'));
end $$;
reset role;
do $$
begin
  -- Cada lectura del acta quedó en la bitácora del anfitrión.
  assert (select count(*) from auditoria.lecturas where objeto_tipo = 'colegiada_acta' and servicio_id = pg_temp.u('b1')) >= 6;
  assert exists (select from auditoria.lecturas where objeto_tipo = 'colegiada_acta' and accion = 'exportar');
end $$;

-- ── 3. Enlace público ───────────────────────────────────────────────────────────────────────────
do $$
declare
  e jsonb;
  x jsonb;
  i integer;
begin
  set local role service_role;
  e := app.programacion_publica(pg_temp.hash('token-de-prueba-990-a'), '198.51.100.7');
  reset role;
  assert e ->> 'estado' = 'publicada' and e ->> 'unidad' = 'Hospital de prueba A'
     and e ->> 'autorizada_por' = 'Jefe Ortopedia A', e::text;
  -- Solo lo de A (no la propuesta de B) y solo lo autorizado.
  assert jsonb_array_length(e -> 'cirugias') = 2, e::text;
  x := e -> 'cirugias' -> 0;
  assert x ->> 'paciente' = 'Paciente Prueba 11' and x ->> 'nss' = '12345678903' and x ->> 'agregado' = '1M1990OR'
     and (x ->> 'edad')::int = 60 and x ->> 'procedimiento_cie9' = '81.54' and x ->> 'cirujano' = 'Dr. Cirujano 11'
     and x ->> 'hora_inicio' = '09:00' and (x ->> 'duracion_min')::int = 60 and x -> 'sangre' ->> 'paquetes' = '2'
     and x -> 'servicio' ->> 'abreviatura' = 'URO' and x ->> 'sala' = 'Sala Colegiada A'
     and x ->> 'clave' ~ '^[0-9a-f]{16}$', x::text;
  -- Nada más: ni ids internos (de la cirugía, la sala, el servicio o personas), ni cama, ni material.
  assert (select array_agg(k order by k) from jsonb_object_keys(x) k)
         = array['agregado', 'cancelada', 'cirujano', 'clave', 'diagnostico', 'diagnostico_cie10', 'duracion_min',
                 'edad', 'fecha', 'hora_fin', 'hora_inicio', 'nss', 'paciente', 'procedimiento', 'procedimiento_cie9',
                 'sala', 'sangre', 'servicio', 'turno'], x::text;
  assert (select array_agg(k order by k) from jsonb_object_keys(x -> 'servicio') k)
         = array['abreviatura', 'color', 'nombre'], x::text;
  assert e::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'ningún uuid en la página: ' || e::text;
  assert (select array_agg(k order by k) from jsonb_object_keys(e) k)
         = array['autorizada_en', 'autorizada_por', 'caduca_en', 'cambios', 'cirugias', 'desde', 'estado', 'hasta',
                 'salas', 'turnos', 'unidad', 'zona'], e::text;
  assert e -> 'salas' = '["Sala Colegiada A"]', e::text;
  -- El cambio posterior, resaltado (sin quién lo hizo), con la clave de su cirugía.
  assert jsonb_array_length(e -> 'cambios') = 1 and not (e -> 'cambios' -> 0 ? 'por')
     and e -> 'cambios' -> 0 ->> 'clave' = (select y ->> 'clave' from jsonb_array_elements(e -> 'cirugias') y
                                             where y ->> 'paciente' = 'Paciente Prueba 12'), e::text;
  -- La lectura quedó anotada (anónima, con su enlace).
  assert exists (select from auditoria.lecturas where objeto_tipo = 'colegiada_enlace' and objeto_id = pg_temp.u('71')
                   and ip = '198.51.100.7');
  -- Un token que no existe, el de otra unidad o vacío: igual que uno apagado.
  set local role service_role;
  assert app.programacion_publica(pg_temp.hash('no-existe'), '198.51.100.8') = '{"estado": "no_disponible"}';
  assert app.programacion_publica(null, '198.51.100.8') = '{"estado": "no_disponible"}';
  assert app.programacion_publica('\x00'::bytea, 'basura') = '{"estado": "no_disponible"}';
  reset role;
end $$;
-- Ni la sesión ni el anónimo llaman a la función pública.
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.programacion_publica(%L, null)', pg_temp.hash('token-de-prueba-990-a'))) = '42501';
end $$;
reset role;
set local role anon;
do $$
begin
  assert pg_temp.error_de(format('select app.programacion_publica(%L, null)', pg_temp.hash('token-de-prueba-990-a'))) = '42501';
end $$;
reset role;

set local role authenticated;
do $$
declare
  e jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f7'));
  e := app.enlace_publico_de(pg_temp.id('ca'));
  assert (e ->> 'cerrada')::boolean and e -> 'enlace' ->> 'id' = pg_temp.u('71')::text
     and (e -> 'enlace' ->> 'version_clave')::int = 7, e::text;
  -- Cambiar: el viejo deja de abrir; el nuevo abre.
  e := app.fn_enlace_publico('cambiar', pg_temp.id('ca'), pg_temp.u('72'), pg_temp.hash('token-de-prueba-990-b'), 7);
  assert e -> 'enlace' ->> 'id' = pg_temp.u('72')::text, e::text;
  assert not (app.fn_enlace_envio_automatico(false));
  assert not (app.enlace_publico_de(pg_temp.id('ca')) ->> 'envio_automatico')::boolean;
end $$;
reset role;
do $$
begin
  set local role service_role;
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-a'), '198.51.100.9') = '{"estado": "no_disponible"}', 'viejo';
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-b'), '198.51.100.9') ->> 'estado' = 'publicada', 'nuevo';
  reset role;
end $$;
set local role authenticated;
do $$
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  -- Apagar: nadie lo abre.
  assert app.fn_enlace_publico('apagar', pg_temp.id('ca')) -> 'enlace' = 'null';
end $$;
reset role;
do $$
declare
  i integer;
begin
  set local role service_role;
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-b'), '198.51.100.9') = '{"estado": "no_disponible"}', 'apagado';
  reset role;
  -- Caduca solo al terminar la semana que cubre.
  insert into privado.colegiada_enlaces (id, unidad_id, servicio_id, ciclo_id, token_hash, version_clave, caduca_en)
  values (pg_temp.u('73'), pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.id('ca'), pg_temp.hash('token-de-prueba-990-c'), 7,
          now() - interval '1 minute');
  assert (select caduca_en from privado.colegiada_enlaces where id = pg_temp.u('71'))
         = app.instante_en_unidad(pg_temp.u('a1'), (select upper(rango) from public.colegiada_ciclos where id = pg_temp.id('ca')), 0);
  set local role service_role;
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-c'), '198.51.100.10') = '{"estado": "no_disponible"}', 'caducado';
  -- Freno: tras 20 enlaces que no sirven desde el mismo origen, espera (también para uno bueno).
  for i in 1 .. 20 loop
    perform app.programacion_publica(pg_temp.hash('adivina-' || i), '203.0.113.5');
  end loop;
  assert app.programacion_publica(pg_temp.hash('token-de-prueba-990-c'), '203.0.113.5') = '{"estado": "espera"}';
  -- Otro origen sigue.
  assert app.programacion_publica(pg_temp.hash('adivina-x'), '203.0.113.6') = '{"estado": "no_disponible"}';
  reset role;
end $$;

-- ── 4. La vecina ────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  c text;
  d jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f2'));
  -- Su directorio: solo su jefe (moderador de fábrica de B).
  d := app.directorio_colegiada();
  assert jsonb_array_length(d -> 'personas') = 1 and d -> 'personas' -> 0 ->> 'nombre' = 'Jefe Ortopedia B', d::text;
  assert not exists (select from jsonb_array_elements(d -> 'servicios') x where x ->> 'id' = pg_temp.sh('a1', 'URO')::text);
  assert app.actas_colegiada() -> 'actas' = '[]';
  -- Cada función con ids de A: no existe.
  foreach c in array array[
      format($q$select app.fn_guardar_persona_colegiada(%L, '{"cargo": "x"}', null)$q$, pg_temp.id('pm')),
      format('select app.fn_quitar_persona_colegiada(%L)', pg_temp.id('pm')),
      format('select app.acta_colegiada(%L, %L)', pg_temp.id('aa'), 'ver'),
      format('select app.foto_acta(%L)', pg_temp.id('aa')),
      format('select app.fn_generar_anexo(%L, null)', pg_temp.id('ca')),
      format('select app.fn_reservar_foto_acta(%L, %L, 10)', pg_temp.id('aa'), 'image/jpeg'),
      format('select app.fn_poner_foto_acta(%L, %L)', pg_temp.id('aa'), pg_temp.id('fo')),
      format('select app.fn_quitar_foto_acta(%L)', pg_temp.id('aa')),
      format('select app.enlace_publico_de(%L)', pg_temp.id('ca')),
      format('select app.fn_enlace_publico(%L, %L, %L, %L, 7)', 'cambiar', pg_temp.id('ca'), gen_random_uuid(),
             pg_temp.hash('vecina'))] loop
    assert pg_temp.error_de(c) = 'P0002', c;
  end loop;
  -- Un servicio del hospital de A no es de B.
  assert pg_temp.mensaje_de(format($q$select app.fn_agregar_personas_colegiada('[{"referencia": "%s", "nombre": "Vecina Uno",
           "servicio_hospital_id": "%s", "huella": "%s"}]')$q$, gen_random_uuid(), pg_temp.sh('a1', 'URO'), pg_temp.hx('v')))
         = 'Persona 1: elige su servicio del hospital';
  -- Su enlace solo muestra lo suyo: se cierra su ciclo.
  perform app.fn_enlace_publico('crear', pg_temp.id('cb'), pg_temp.u('74'), pg_temp.hash('token-de-prueba-990-vecina'), 7);
  perform app.fn_iniciar_junta(pg_temp.id('cb'), null);
  perform app.fn_cerrar_colegiada(pg_temp.id('cb'), null);
  assert jsonb_array_length(app.actas_colegiada() -> 'actas') = 1;
end $$;
reset role;
do $$
declare
  e jsonb;
begin
  -- A no cambió por lo que hizo B.
  assert (select foto_archivo_id from public.colegiada_actas where id = pg_temp.id('aa')) = pg_temp.id('fo');
  assert (select count(*) from privado.colegiada_enlaces where ciclo_id = pg_temp.id('ca')) = 3;
  assert exists (select from public.personal where id = pg_temp.id('pm') and activo);
  set local role service_role;
  e := app.programacion_publica(pg_temp.hash('token-de-prueba-990-vecina'), '198.51.100.20');
  reset role;
  assert e ->> 'unidad' = 'Hospital de prueba B' and jsonb_array_length(e -> 'cirugias') = 1
     and e -> 'cirugias' -> 0 ->> 'paciente' = 'Paciente Prueba 14', e::text;
end $$;

-- ── 5. Quitar a una persona (al final: deja de entrar y de recibir el enlace) ─────────────────
set local role authenticated;
do $$
declare
  d jsonb;
begin
  perform pg_temp.cuenta(pg_temp.u('f1'));
  perform app.fn_quitar_persona_colegiada(pg_temp.id('pa'));
  d := app.directorio_colegiada();
  assert not exists (select from jsonb_array_elements(d -> 'personas') x where x ->> 'personal_id' = pg_temp.id('pa')::text);
  assert pg_temp.error_de(format('select app.fn_quitar_persona_colegiada(%L)', pg_temp.id('pa'))) = 'P0002';
end $$;
reset role;
do $$
begin
  assert not (select activo from public.personal where id = pg_temp.id('pa')), 'Acceso: de baja';
  assert (select baja_en is not null and baja_por = pg_temp.u('e1') from public.colegiada_personas where personal_id = pg_temp.id('pa'));
  assert jsonb_array_length(app.colegiada_destinatarios_enlace(pg_temp.u('a1'))) = 2;
  assert app.personas_de_servicio_hospital(pg_temp.u('a1'), pg_temp.sh_argus('b3')) = 1, 'el moderador de Cirugía A';
  assert app.personas_de_servicio_hospital(pg_temp.u('a1'), pg_temp.sh('a1', 'CG')) = 0, 'Mario ya no';
end $$;

rollback;
