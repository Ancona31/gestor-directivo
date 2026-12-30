-- Pruebas de 0809 (acceso, foto de perfil). Dos unidades: A (la que se prueba) y B (la vecina: ni
-- ve ni toca las fotos de A; su jefe no las quita).
-- · Reservar → (el servidor sube) → confirmar: solo la persona de la sesión propia desbloqueada (o
--   la cuenta del jefe); la ruta lleva unidad, servicio y persona; el objeto debe ser WebP ≤ 256 KB.
-- · Cambiar retira la anterior (deja de servirse); una sola vigente por persona.
-- · Leer: Storage y app.fotos_de solo dan la vigente de alguien del mismo servicio y unidad, con
--   sesión vigente (nunca bloqueada ni sin sesión).
-- · Quitar: la propia (Mi acceso) o, el jefe o suplente, la de alguien de su servicio. Eventos.
-- · Jefatura › Accesos: falta_foto (residente sin foto vigente).
-- · Sin escritura directa en la tabla ni en el bucket.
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
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000809' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-809', 'sha256'), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-809-' || n, 'UTF8')) $$;
-- «El servidor sube el objeto» (aquí, como el dueño: la app no tiene política de inserción).
create or replace function pg_temp.subir(ruta text, mime text, bytes integer) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('perfiles', ruta, jsonb_build_object('size', bytes, 'mimetype', mime))
$$;
create or replace function pg_temp.vigentes(persona uuid) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select count(*)::integer from public.fotos_perfil
   where personal_id = persona and confirmada_en is not null and retirada_en is null
$$;
create or replace function pg_temp.eventos(persona uuid, t text) returns integer
language sql security definer set search_path = pg_catalog, public as $$
  select count(*)::integer from public.eventos_acceso where personal_id = persona and tipo = t
$$;
create or replace function pg_temp.bloquear(sesion uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, bloqueada_en)
  values (sesion, now(), now())
  on conflict (sesion_id) do update set bloqueada_en = now(), desbloqueada_en = null
$$;
create or replace function pg_temp.desbloquear(sesion uuid) returns void
language sql security definer set search_path = pg_catalog, public as $$
  update privado.actividad_sesiones set bloqueada_en = null, desbloqueada_en = now(), actividad_en = now()
   where sesion_id = sesion
$$;
create temp table r (n text primary key, ruta text, id uuid);
grant all on r to public;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 (cuenta f1); residente c1 (teléfono d1); médico de base c2 (teléfono d2);
--   residente c3 (sin teléfono, sin foto).
-- B (a2/b2): jefe e2 (cuenta f2); residente c8 (teléfono d8).
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Cirugía B', 'cirugia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous) select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefa Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Beto Dos'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
  select p.id, p.unidad_id, p.servicio_id, 'R1' from public.personal p
   where p.id in (pg_temp.u('c1'), pg_temp.u('c3'), pg_temp.u('c8'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), '80900002');
insert into privado.pines (personal_id, hash, version, pimienta_version)
  select x, crypt(pg_temp.ph(x, '135792'), gen_salt('bf', 4)), 2, 1
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8')]) x;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel1'), 'Tel 1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('tel1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c2'), 'pin', pg_temp.eq('tel2'), 'Tel 2', null),
                           pg_temp.u('d2'), true, pg_temp.eq('tel2'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('tel8'), 'Tel 8', null),
                           pg_temp.u('d8'), true, pg_temp.eq('tel8'))).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Forma y privilegios ─────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.fn_reservar_foto()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_confirmar_foto(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_quitar_foto(uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fotos_de(uuid[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_reservar_foto()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fotos_de(uuid[])', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_reservar_foto()', 'EXECUTE'),
    'la clave de servicio no reserva por nadie: la reserva es de la sesión';
  assert not has_function_privilege('authenticated', 'app.persona_de_mi_foto()', 'EXECUTE');
  assert not has_table_privilege('authenticated', 'public.fotos_perfil', 'INSERT, UPDATE, DELETE, TRUNCATE');
  assert not has_column_privilege('authenticated', 'public.fotos_perfil', 'creado_por_sesion', 'SELECT')
     and not has_column_privilege('authenticated', 'public.fotos_perfil', 'retirada_por', 'SELECT'),
    'la sesión que la subió y quién la retiró no se leen';
  assert has_column_privilege('authenticated', 'public.fotos_perfil', 'ruta', 'SELECT');
  assert not has_table_privilege('service_role', 'public.fotos_perfil', 'SELECT, INSERT, UPDATE, DELETE');
  assert (select not public and file_size_limit = 262144 and allowed_mime_types = array['image/webp']
            from storage.buckets where id = 'perfiles'), 'bucket privado, solo WebP de hasta 256 KB';
  assert (select array_agg(polcmd::text) from pg_policy
           where polrelid = 'storage.objects'::regclass and polname like 'gestor\_perfiles\_%') = array['r'],
    'en el bucket de perfiles la app solo lee';
  assert app.foto_obligatoria('residente') and not app.foto_obligatoria('medico_base')
     and not app.foto_obligatoria('jefe');
end $$;

-- ── 1. Sin sesión propia desbloqueada no se sube ni se lee ─────────────────────
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select * from app.fn_reservar_foto()') = '42501', 'sin sesión';
  assert pg_temp.error_de('select * from app.fotos_de(array[]::uuid[])') = '42501', 'sin sesión no lee';
  assert not exists (select from app.mi_foto());
end $$;
reset role;
select pg_temp.bloquear(pg_temp.u('d1'));
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de('select * from app.fn_reservar_foto()') = '42501', 'sesión bloqueada';
  assert pg_temp.error_de('select * from app.fotos_de(array[]::uuid[])') = '42501', 'bloqueada no lee';
end $$;
reset role;
select pg_temp.desbloquear(pg_temp.u('d1'));

-- ── 2. La residente A sube su foto ─────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
insert into r select 'c1a', x.ruta, x.id from app.fn_reservar_foto() x;
do $$
declare
  v r;
begin
  select * into v from r where n = 'c1a';
  assert v.ruta = pg_temp.u('a1') || '/' || pg_temp.u('b1') || '/' || pg_temp.u('c1') || '/' || v.id || '.webp',
    'ruta <unidad>/<servicio>/<persona>/<id>.webp: ' || v.ruta;
  assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', v.id)) = 'P0002', 'aún no está en Storage';
  -- La app no puede subir al bucket (ni a su propia ruta).
  assert pg_temp.error_de(format($q$insert into storage.objects (bucket_id, name, metadata)
    values ('perfiles', %L, '{"size": 100, "mimetype": "image/webp"}')$q$, v.ruta)) is not null;
  -- Sin foto aún: obligatoria y vacía.
  assert (select ruta is null and obligatoria from app.mi_foto());
end $$;
reset role;
select pg_temp.subir((select ruta from r where n = 'c1a'), 'image/png', 1000);
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from r where n = 'c1a'))) = '22023',
    'debe ser WebP';
end $$;
reset role;
update storage.objects set metadata = '{"size": 300000, "mimetype": "image/webp"}'
 where bucket_id = 'perfiles' and name = (select ruta from r where n = 'c1a');
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from r where n = 'c1a'))) = '22023',
    'más de 256 KB';
end $$;
reset role;
update storage.objects set metadata = '{"size": 48000, "mimetype": "image/webp"}'
 where bucket_id = 'perfiles' and name = (select ruta from r where n = 'c1a');

-- Otra persona del servicio no confirma la reserva ajena.
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from r where n = 'c1a'))) = 'P0002';
end $$;
select pg_temp.como(pg_temp.u('d1'));
do $$
declare
  v_ruta text := (select ruta from r where n = 'c1a');
begin
  assert app.fn_confirmar_foto((select id from r where n = 'c1a')) = v_ruta;
  assert app.fn_confirmar_foto((select id from r where n = 'c1a')) = v_ruta, 'idempotente';
  assert (select ruta = v_ruta and obligatoria from app.mi_foto());
  assert pg_temp.vigentes(pg_temp.u('c1')) = 1 and pg_temp.eventos(pg_temp.u('c1'), 'foto_cambiada') = 1;
  -- Ella la lee en Storage y en la tabla.
  assert (select count(*) from storage.objects where bucket_id = 'perfiles') = 1;
  assert (select count(*) from public.fotos_perfil) = 1;
end $$;

-- ── 3. El mismo servicio la ve; la vecina no ───────────────────────────────────
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'perfiles') = 1, 'mismo servicio la ve';
  assert (select array_agg(personal_id) from app.fotos_de(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c8')]))
       = array[pg_temp.u('c1')];
  assert pg_temp.error_de('select * from app.fotos_de(array_fill(gen_random_uuid(), array[501]))') = '22023';
end $$;
select pg_temp.como(pg_temp.u('d8'));
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'perfiles'), 'la vecina no ve el objeto';
  assert not exists (select from public.fotos_perfil), 'la vecina no ve la fila';
  assert not exists (select from app.fotos_de(array[pg_temp.u('c1')])), 'ni por la función';
  assert not app.puede_leer_foto((select ruta from r where n = 'c1a'));
end $$;
-- El jefe vecino tampoco la ve ni la quita.
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'perfiles');
  assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', pg_temp.u('c1'))) = 'P0002';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 1;
  assert (select array_agg(personal_id) from app.accesos_del_servicio() where falta_foto) = array[pg_temp.u('c8')],
    'su residente sin foto';
end $$;
-- Bloqueada, ni ella misma la lee.
reset role;
select pg_temp.bloquear(pg_temp.u('d1'));
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert not exists (select from storage.objects where bucket_id = 'perfiles'), 'sesión bloqueada no ve fotos';
end $$;
reset role;
select pg_temp.desbloquear(pg_temp.u('d1'));

-- ── 4. Cambiarla retira la anterior ────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
insert into r select 'c1b', x.ruta, x.id from app.fn_reservar_foto() x;
reset role;
select pg_temp.subir((select ruta from r where n = 'c1b'), 'image/webp', 51000);
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert app.fn_confirmar_foto((select id from r where n = 'c1b')) = (select ruta from r where n = 'c1b');
  assert pg_temp.vigentes(pg_temp.u('c1')) = 1, 'una sola vigente';
  assert pg_temp.error_de(format('select app.fn_confirmar_foto(%L)', (select id from r where n = 'c1a'))) = 'P0001',
    'la anterior ya no vuelve';
end $$;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert (select array_agg(name) from storage.objects where bucket_id = 'perfiles')
       = array[(select ruta from r where n = 'c1b')], 'la anterior deja de servirse';
  assert (select array_agg(ruta) from app.fotos_de(array[pg_temp.u('c1')])) = array[(select ruta from r where n = 'c1b')];
end $$;
reset role;
do $$
begin
  assert (select motivo_retiro from public.fotos_perfil where id = (select id from r where n = 'c1a')) = 'cambiada';
  assert (select count(*) from storage.objects where bucket_id = 'perfiles') = 2, 'el objeto viejo se queda';
end $$;

-- ── 5. Sin escritura directa ───────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de($q$update public.fotos_perfil set retirada_en = null$q$) is not null;
  assert pg_temp.error_de($q$delete from public.fotos_perfil$q$) is not null;
  assert pg_temp.error_de(format($q$insert into public.fotos_perfil (unidad_id, servicio_id, personal_id, ruta, creado_por_sesion)
    values (%L, %L, %L, 'x', %L)$q$, pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c1'), pg_temp.u('d1'))) is not null;
end $$;
-- Update y delete en Storage no alcanzan nada (sin política).
update storage.objects set name = name || 'x' where bucket_id = 'perfiles';
-- En Supabase real, además, storage.protect_delete rechaza todo delete directo: también cuenta.
do $$
begin
  delete from storage.objects where bucket_id = 'perfiles';
exception when others then
  null;
end $$;
reset role;
do $$
begin
  assert (select count(*) from storage.objects where bucket_id = 'perfiles' and name like '%.webp') = 2;
end $$;

-- ── 6. Jefatura: falta_foto y quitar ───────────────────────────────────────────
set local role authenticated;
-- Un residente no quita fotos ajenas.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', pg_temp.u('c2'))) = '42501';
end $$;
select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  v record;
begin
  select * into v from app.accesos_del_servicio() where personal_id = pg_temp.u('c1');
  assert not v.falta_foto, 'con foto';
  select * into v from app.accesos_del_servicio() where personal_id = pg_temp.u('c3');
  assert v.falta_foto, 'residente sin foto';
  select * into v from app.accesos_del_servicio() where personal_id = pg_temp.u('c2');
  assert not v.falta_foto, 'opcional para el médico de base';
  -- La jefa ve la foto de su servicio.
  assert (select count(*) from storage.objects where bucket_id = 'perfiles') = 1;
  assert pg_temp.error_de(format('select app.fn_quitar_foto(%L)', pg_temp.u('c8'))) = 'P0002', 'la vecina no';
  assert app.fn_quitar_foto(pg_temp.u('c1'));
  assert not app.fn_quitar_foto(pg_temp.u('c1')), 'ya no hay';
  assert pg_temp.vigentes(pg_temp.u('c1')) = 0 and pg_temp.eventos(pg_temp.u('c1'), 'foto_quitada') = 1;
  select * into v from app.accesos_del_servicio() where personal_id = pg_temp.u('c1');
  assert v.falta_foto, 'tendrá que subir otra';
  assert not exists (select from storage.objects where bucket_id = 'perfiles'), 'ya no se sirve';
end $$;
reset role;
do $$
begin
  assert (select motivo_retiro = 'quitada_por_jefatura' and retirada_por = pg_temp.u('e1')
            from public.fotos_perfil where id = (select id from r where n = 'c1b'));
end $$;
set local role authenticated;
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert (select ruta is null and obligatoria from app.mi_foto()), 'se le pide otra';
end $$;

-- ── 7. El médico de base sube y quita la suya; la jefa sube la propia ──────────
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  assert not app.fn_quitar_mi_foto(), 'no tenía';
  assert (select ruta is null and not obligatoria from app.mi_foto());
end $$;
insert into r select 'c2a', x.ruta, x.id from app.fn_reservar_foto() x;
reset role;
select pg_temp.subir((select ruta from r where n = 'c2a'), 'image/webp', 30000);
set local role authenticated;
select pg_temp.como(pg_temp.u('d2'));
do $$
begin
  perform app.fn_confirmar_foto((select id from r where n = 'c2a'));
  assert app.fn_quitar_mi_foto();
  assert pg_temp.vigentes(pg_temp.u('c2')) = 0 and pg_temp.eventos(pg_temp.u('c2'), 'foto_quitada') = 1;
end $$;
select pg_temp.como(pg_temp.u('f1'));
insert into r select 'e1a', x.ruta, x.id from app.fn_reservar_foto() x;
do $$
begin
  assert (select ruta like pg_temp.u('a1') || '/' || pg_temp.u('b1') || '/' || pg_temp.u('e1') || '/%' from r where n = 'e1a');
end $$;
reset role;

-- ── 8. Freno de reservas ───────────────────────────────────────────────────────
insert into public.fotos_perfil (unidad_id, servicio_id, personal_id, ruta, creado_por_sesion)
  select pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c3'), 'relleno-' || n, pg_temp.u('d3')
    from generate_series(1, 20) n;
-- c3 aún no tiene teléfono: se le da uno para probar el freno.
insert into privado.pines (personal_id, hash, version, pimienta_version)
  values (pg_temp.u('c3'), crypt(pg_temp.ph(pg_temp.u('c3'), '135792'), gen_salt('bf', 4)), 2, 1);
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c3'), 'pin', pg_temp.eq('tel3'), 'Tel 3', null),
                           pg_temp.u('d3'), true, pg_temp.eq('tel3'))).id;
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  assert pg_temp.error_de('select * from app.fn_reservar_foto()') = '54000', '20 por hora';
end $$;
reset role;

rollback;
