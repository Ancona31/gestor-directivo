-- Pruebas de 1120 (la CIE-9 legible para quien ve la colegiada). Dos unidades:
--   A (a1): Ortopedia A (b1, anfitrión de la colegiada; su jefe e1 modera de fábrica), Cirugía A
--   (b3) con el moderador nombrado sin jefatura c7; médico de la colegiada ca; residente c6
--   (personal); proveedor cb; kiosko y quirófano por enlace.
--   B (a2): Ortopedia B (b2), la vecina, con su colegiada y su médico de la colegiada cf.
-- · Leen public.cat_cie9 (el catálogo completo y un código concreto): el moderador sin jefatura
--   (ámbito nulo), el médico de la colegiada (ámbito colegiada), el jefe, el personal y el quirófano.
-- · No la leen: sin sesión, kiosko y proveedor.
-- · La colegiada vecina solo gana el catálogo global: nada de la colegiada ni de las cirugías de A.
begin;
\ir lib/computadora_del_piso.sql
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001120' || n)::uuid $$;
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

-- ── Datos ──────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital A 1120'), (pg_temp.u('a2'), 'Hospital B 1120');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a1'), 'Cirugía A', 'cirugia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios
   where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), false from unnest(array['f1', 'f2', 'f7']) x;
insert into auth.users (id, is_anonymous)
  select pg_temp.u(x), true from unnest(array['d6', 'd7', 'd8', 'db', 'dc', 'dd']) x;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Ortopedia A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Ortopedia B', pg_temp.u('f2')),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Seis', null),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), 'medico_base', 'Moderador Siete', pg_temp.u('f7')),
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Colegiada Urología', null),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Colegiada Vecina', null),
  (pg_temp.u('cb'), pg_temp.u('a1'), pg_temp.u('b1'), 'proveedor', 'Proveedor Once', null);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b3'), '98001127');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado) values
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'R2');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre) values
  (pg_temp.u('ca'), pg_temp.u('a1'), pg_temp.u('b1'), 'colegiada_medico', 'Urología'),
  (pg_temp.u('cf'), pg_temp.u('a2'), pg_temp.u('b2'), 'colegiada_medico', 'Urología B');
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
  values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c7'), pg_temp.u('b3'));
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id,
                                         nombre_fijo, compartida, origen, recordado) values
  (pg_temp.u('d6'), pg_temp.u('b1'), pg_temp.u('a1'), 'personal', pg_temp.u('c6'), true, false, 'pin', true),
  (pg_temp.u('dc'), pg_temp.u('b1'), pg_temp.u('a1'), 'colegiada', pg_temp.u('ca'), true, false, 'pin', true),
  (pg_temp.u('dd'), pg_temp.u('b2'), pg_temp.u('a2'), 'colegiada', pg_temp.u('cf'), true, false, 'pin', true),
  (pg_temp.u('db'), pg_temp.u('b1'), pg_temp.u('a1'), 'proveedor', pg_temp.u('cb'), true, false, 'pin', true);
-- Kiosko y quirófano de A, por enlace.
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'kiosko'), pg_temp.u('d7'), null, null)).id;
select (pg_temp.abrir_sin_persona(pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano'), pg_temp.u('d8'), null, null)).id;
-- Una cirugía de A: la colegiada vecina no la ve.
insert into public.pacientes (id, unidad_id, servicio_id, nss, agregado, nombre_completo) values
  (pg_temp.u('71'), pg_temp.u('a1'), pg_temp.u('b3'), app.normalizar_nss('9800000013'), '1M1990OR', 'Externa Uno 1120');
insert into public.cirugias (id, unidad_id, servicio_id, paciente_id, origen, estado, diagnostico_texto,
                             procedimiento_planeado_texto, requiere_material) values
  (pg_temp.u('81'), pg_temp.u('a1'), pg_temp.u('b3'), pg_temp.u('71'), 'externa', 'en_cola', 'Fractura', 'Osteosíntesis', false);
create temp table total (n bigint);
insert into total select count(*) from public.cat_cie9;
grant select on total to public;
grant execute on all functions in schema pg_temp to public;

do $$ begin
  assert (select n from total) > 1000, 'la CIE-9 completa está cargada';
  assert exists (select from public.cat_cie9 where codigo = '79.35' and tipo = 'Q');
end $$;

-- ── 1. Leen el catálogo ───────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  r record;
begin
  for r in select * from (values
      ('cuenta', 'f7', null), ('como', 'dc', 'colegiada'), ('como', 'dd', 'colegiada'),
      ('cuenta', 'f1', 'jefe'), ('como', 'd6', 'personal'))
      v (via, quien, ambito) loop
    if r.via = 'cuenta' then perform pg_temp.cuenta(pg_temp.u(r.quien)); else perform pg_temp.como(pg_temp.u(r.quien)); end if;
    assert app.ambito() is not distinct from r.ambito, r.quien || ' ' || coalesce(app.ambito(), 'nulo');
    assert (select count(*) from public.cat_cie9) = (select n from total), r.quien;
    assert (select descripcion from public.cat_cie9 where codigo = '79.35') is not null, r.quien;
    -- La lectura laxa de las sugerencias (candidatos amplios) también.
    assert exists (select from public.cat_cie9 where valido and busqueda_texto ilike '%artroplast%'), r.quien;
  end loop;
  -- El moderador sin jefatura y el médico de la colegiada ven la colegiada (de eso depende).
  perform pg_temp.cuenta(pg_temp.u('f7'));
  assert app.ve_colegiada();
  perform pg_temp.como(pg_temp.u('dc'));
  assert app.ve_colegiada();
end $$;

-- ── 2. No la leen: sin sesión, un equipo sin persona (1460), proveedor ──────────────────────────────────
do $$
declare
  r record;
begin
  for r in select * from (values ('d7'), ('d8'), ('db'), (null)) v (quien) loop
    perform pg_temp.como(pg_temp.u(r.quien));
    assert (select count(*) from public.cat_cie9) = 0, coalesce(r.quien, 'sin sesión');
    assert not exists (select from app.buscar_cie9('79.35', 5)), coalesce(r.quien, 'sin sesión');
  end loop;
end $$;

-- ── 3. La vecina: solo el catálogo global, nada de A ──────────────────────────────
do $$ begin
  perform pg_temp.como(pg_temp.u('dd'));
  assert (select count(*) from public.cat_cie9 where codigo = '79.35') = 1;
  assert not exists (select from public.cirugias where unidad_id = pg_temp.u('a1'));
  assert not exists (select from public.pacientes where unidad_id = pg_temp.u('a1'));
  assert not exists (select from public.colegiada_miembros where unidad_id = pg_temp.u('a1'));
  assert not exists (select from public.moderadores_colegiada where unidad_id = pg_temp.u('a1'));
  -- Y el médico de la colegiada de A no ve nada de B.
  perform pg_temp.como(pg_temp.u('dc'));
  assert not exists (select from public.colegiada_miembros where unidad_id = pg_temp.u('a2'));
end $$;
reset role;

-- ── 4. Nadie escribe desde la app ─────────────────────────────────────────────────
do $$ begin
  assert not has_table_privilege('authenticated', 'public.cat_cie9', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.cat_cie9', 'UPDATE');
  assert not has_table_privilege('authenticated', 'public.cat_cie9', 'DELETE');
  assert not has_table_privilege('anon', 'public.cat_cie9', 'SELECT');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.cat_cie9'::regclass);
  assert not exists (select from pg_policies where schemaname = 'public' and tablename = 'cat_cie9'
                      and (qual = 'true' or cmd <> 'SELECT'));
end $$;

rollback;
