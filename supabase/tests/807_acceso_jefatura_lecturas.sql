-- Pruebas de 0807 (acceso, lecturas de Jefatura › Accesos). Dos unidades: A (la que se prueba) y
-- B (la vecina: su jefe solo ve lo suyo).
-- · accesos_del_servicio: médicos de base y residentes activos del servicio de la sesión, con su
--   estado (Activo, Falta crear PIN, Código vencido, PIN apagado, Termina rotación), código
--   vigente, fin, último ingreso (equipos o computadora del piso) y equipos recordados.
-- · resumen_accesos_del_servicio: «N de M ya crearon su PIN».
-- · revisar_personas_nuevas: quién ya está (sin acentos ni mayúsculas), en el orden de la lista.
-- · Solo jefe o suplente.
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
language sql as $$ select ('00000000-0000-0000-0000-0000000807' || n)::uuid $$;
create or replace function pg_temp.ph(persona uuid, pin text) returns text
language sql as $$ select encode(hmac(persona::text || ':' || pin, 'pimienta-de-prueba-807', 'sha256'), 'hex') $$;
create or replace function pg_temp.eq(n text) returns bytea
language sql as $$ select sha256(convert_to('equipo-807-' || n, 'UTF8')) $$;
create or replace function pg_temp.hoy() returns date
language sql security definer set search_path = pg_catalog, public as $$
  select app.hoy_del_servicio(pg_temp.u('b1'))
$$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefa e1 (cuenta f1); c1 residente con PIN y su teléfono d1 → activo; c2 rotante (fin
--   en 20 días) con PIN → termina rotación; c3 sin PIN con código de alta vigente → falta PIN;
--   c4 médico de base sin PIN con código vencido → código vencido; c5 con PIN apagado; c6 solo con
--   PIN de 4 → falta PIN (entró en la computadora del piso ayer); c7 dado de baja (no aparece).
-- B (a2/b2): jefe e2 (cuenta f2); residente c8 con PIN.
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
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Ana Uno', true),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Bruno Dos', true),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Carla Tres', true),
  (pg_temp.u('c5'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Elena Cinco', true),
  (pg_temp.u('c6'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Fabio Seis', true),
  (pg_temp.u('c7'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Gina Siete', false),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Ana Vecina', true);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
  select p.id, p.unidad_id, p.servicio_id, 'R1', p.id = pg_temp.u('c2'),
         case when p.id = pg_temp.u('c2') then pg_temp.hoy() + 20 end
    from public.personal p where p.tipo = 'residente' and p.servicio_id in (pg_temp.u('b1'), pg_temp.u('b2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), 'medico_base', 'Darío Cuatro');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.u('c4'), pg_temp.u('a1'), pg_temp.u('b1'), '80700004');
insert into privado.pines (personal_id, hash, version, pimienta_version, apagado_en)
  select x, crypt(pg_temp.ph(x, '135792'), gen_salt('bf', 4)), 2, 1,
         case when x = pg_temp.u('c5') then now() end
    from unnest(array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c5'), pg_temp.u('c8')]) x;
insert into privado.pines (personal_id, hash) values (pg_temp.u('c6'), crypt('4321', gen_salt('bf', 4)));
insert into privado.codigos_acceso (unidad_id, servicio_id, personal_id, tipo, huella, creado_por, creado_en, vence_en)
values
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c3'), 'alta', sha256('c3'), pg_temp.u('e1'), now(), now() + interval '7 days'),
  (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c4'), 'alta', sha256('c4'), pg_temp.u('e1'),
   now() - interval '8 days', now() - interval '1 day');
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c1'), 'pin', pg_temp.eq('tel1'), 'Tel 1', null),
                           pg_temp.u('d1'), true, pg_temp.eq('tel1'))).id;
select (app.canjear_boleto(app.emitir_boleto(pg_temp.u('c8'), 'pin', pg_temp.eq('tel8'), 'Tel 8', null),
                           pg_temp.u('d8'), true, pg_temp.eq('tel8'))).id;
insert into public.eventos_acceso (unidad_id, servicio_id, personal_id, tipo, ocurrido_en)
values (pg_temp.u('a1'), pg_temp.u('b1'), pg_temp.u('c6'), 'desbloqueo_piso', now() - interval '1 day');
grant execute on all functions in schema pg_temp to public;

do $$
begin
  assert has_function_privilege('authenticated', 'app.accesos_del_servicio()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.resumen_accesos_del_servicio()', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.revisar_personas_nuevas(text[])', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.accesos_del_servicio()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.accesos_del_servicio()', 'EXECUTE');
end $$;

set local role authenticated;
-- Un residente no lee esto.
select pg_temp.como(pg_temp.u('d1'));
do $$
begin
  assert pg_temp.error_de('select * from app.accesos_del_servicio()') = '42501';
  assert pg_temp.error_de('select * from app.resumen_accesos_del_servicio()') = '42501';
  assert pg_temp.error_de($q$select * from app.revisar_personas_nuevas(array['Ana Uno'])$q$) = '42501';
end $$;

select pg_temp.como(pg_temp.u('f1'));
do $$
declare
  r record;
begin
  assert (select array_agg(personal_id order by nombre) from app.accesos_del_servicio())
       = array[pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c4'), pg_temp.u('c5'), pg_temp.u('c6')],
    'activos, sin la jefa, la baja ni la vecina';
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c1');
  assert r.estado = 'activo' and r.tiene_pin and r.grupo = 'residente' and r.equipos = 1
     and r.ultimo_ingreso is not null and r.codigo_tipo is null and r.falta_foto; -- 0809: residente sin foto
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c2');
  assert r.estado = 'termina_rotacion' and r.fin_acceso = pg_temp.hoy() + 20 and r.tiene_pin and r.equipos = 0
     and r.ultimo_ingreso is null;
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c3');
  assert r.estado = 'falta_pin' and not r.tiene_pin and r.codigo_tipo = 'alta' and r.codigo_vence_en > now();
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c4');
  assert r.estado = 'codigo_vencido' and r.grupo = 'medico_base' and r.codigo_tipo is null;
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c5');
  assert r.estado = 'pin_apagado' and not r.tiene_pin;
  select * into r from app.accesos_del_servicio() where personal_id = pg_temp.u('c6');
  assert r.estado = 'falta_pin' and not r.tiene_pin and r.ultimo_ingreso = now() - interval '1 day',
    'solo PIN de 4: le falta el de 6; entró en el piso';

  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 6 and r.con_pin = 2, format('%s de %s', r.con_pin, r.total);

  assert (select array_agg(orden::text || ':' || coalesce(persona::text, '-') order by orden)
            from app.revisar_personas_nuevas(array['ANA  úno', '', 'Nadie Nuevo', 'Ana Vecina', ' darío cuatro ']))
       = array['1:' || pg_temp.u('c1'), '3:-', '4:-', '5:' || pg_temp.u('c4')],
    'sin acentos ni mayúsculas; la de la vecina no cuenta; el vacío se omite';
  assert (select nombre from app.revisar_personas_nuevas(array['  Nadie   Nuevo '])) = 'Nadie Nuevo';
  assert (select persona from app.revisar_personas_nuevas(array['Gina Siete'])) is null, 'la baja no cuenta';
end $$;

-- La jefa de B: solo lo suyo.
select pg_temp.como(pg_temp.u('f2'));
do $$
declare
  r record;
begin
  assert (select array_agg(personal_id) from app.accesos_del_servicio()) = array[pg_temp.u('c8')];
  select * into r from app.resumen_accesos_del_servicio();
  assert r.total = 1 and r.con_pin = 1;
  assert (select persona from app.revisar_personas_nuevas(array['Ana Uno'])) is null;
end $$;
reset role;

rollback;
