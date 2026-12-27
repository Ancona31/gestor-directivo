-- Pruebas de 0801 (acceso, arreglos). Tres unidades: A (UTC−11), B (UTC+14) y C (su tarea falla).
-- · Zona de la unidad: el «hoy» de A va siempre un día o más atrás del de B. Una rotación que
--   termina «hoy en A» sigue con acceso en A (sesión, canje, enlace nuevo, computadora del piso);
--   la misma fecha en B ya pasó y allá el acceso se cierra.
-- · app.revocar_sesion(sesion, nueva): revoca la anterior solo si es del mismo servicio y unidad
--   que la nueva; nunca alcanza a la vecina; sin sesión nueva vigente, 42501; solo el servidor.
-- · app.fn_cerrar_equipos_de(persona): el jefe (o su suplente) cierra los teléfonos de esa persona;
--   la computadora del piso solo se bloquea y queda sin nombre; un dispositivo compartido pierde
--   el nombre. Nada de la unidad vecina: ni la persona ni sus equipos. Sin ser jefe, 42501.
-- · app.mantener_accesos(): procesa A y B (cada una con su «hoy») aunque C falle; lo de C queda
--   como estaba. Cierra sesiones inactivas o vencidas, revoca enlaces de quien ya no tiene acceso
--   y avisa del fin de una rotación próxima, cada cosa en su servicio.
begin;
\ir lib/computadora_del_piso.sql
-- Las unidades de esta prueba viven en zonas lejanas, fuera de las de México (1352).
drop trigger if exists zona_de_mexico on public.unidades;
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
create or replace function pg_temp.s(id uuid) returns public.sesiones_dispositivo
language sql as $$ select * from public.sesiones_dispositivo x where x.id = s.id $$;
create or replace function pg_temp.u(n text) returns uuid
language sql as $$ select ('00000000-0000-0000-0000-0000000801' || n)::uuid $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────
-- A (a1/b1): jefe e1 (cuenta f1); residentes c1 (termina hoy en A) y c2 (terminó ayer en A);
--            residente c3 (termina en 3 días: aviso); teléfonos d1 y d2 de c1; piso d3;
--            dispositivo de quirófano d4.
-- B (a2/b2): jefe e2 (cuenta f2); residente c9 (termina «hoy en A», ya pasado en B) y c8 (sin fin);
--            teléfono d8 de c8 (luego da).
-- C (a3/b3): residente c7, teléfono d7 (su tarea falla).
insert into public.unidades (id, nombre, zona_horaria) values
  (pg_temp.u('a1'), 'Hospital de prueba A', 'Pacific/Pago_Pago'),
  (pg_temp.u('a2'), 'Hospital de prueba B', 'Pacific/Kiritimati'),
  (pg_temp.u('a3'), 'Hospital de prueba C', 'Pacific/Kiritimati');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia'),
  (pg_temp.u('b3'), pg_temp.u('a3'), 'Ortopedia C', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas)
  select id, unidad_id, 4, '{}' from public.servicios where id in (pg_temp.u('b1'), pg_temp.u('b2'), pg_temp.u('b3'));
insert into auth.users (id, is_anonymous) values (pg_temp.u('f1'), false), (pg_temp.u('f2'), false);
insert into auth.users (id, is_anonymous)
  select pg_temp.u('d' || n), true from generate_series(0, 9) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  (pg_temp.u('e1'), pg_temp.u('a1'), pg_temp.u('b1'), 'jefe', 'Jefe Prueba A', pg_temp.u('f1')),
  (pg_temp.u('e2'), pg_temp.u('a2'), pg_temp.u('b2'), 'jefe', 'Jefe Prueba B', pg_temp.u('f2'));
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  (pg_temp.u('c1'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Uno A'),
  (pg_temp.u('c2'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Dos A'),
  (pg_temp.u('c3'), pg_temp.u('a1'), pg_temp.u('b1'), 'residente', 'Residente Tres A'),
  (pg_temp.u('c9'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Nueve B'),
  (pg_temp.u('c8'), pg_temp.u('a2'), pg_temp.u('b2'), 'residente', 'Residente Ocho B'),
  (pg_temp.u('c7'), pg_temp.u('a3'), pg_temp.u('b3'), 'residente', 'Residente Siete C');
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante, fin_rotacion)
  select p.id, p.unidad_id, p.servicio_id, 'R1', f is not null, f
    from public.personal p
    cross join lateral (select case p.id
      when pg_temp.u('c1') then app.hoy_del_servicio(pg_temp.u('b1'))
      when pg_temp.u('c2') then app.hoy_del_servicio(pg_temp.u('b1')) - 1
      when pg_temp.u('c3') then app.hoy_del_servicio(pg_temp.u('b1')) + 3
      when pg_temp.u('c9') then app.hoy_del_servicio(pg_temp.u('b1'))
    end as f) x
   where p.id in (pg_temp.u('c1'), pg_temp.u('c2'), pg_temp.u('c3'), pg_temp.u('c9'), pg_temp.u('c8'), pg_temp.u('c7'));
insert into privado.pines (personal_id, hash) values (pg_temp.u('c1'), crypt('8011', gen_salt('bf', 4)));

create temp table tok as
  select app.crear_enlace_persona(pg_temp.u('c1')) as c1,
         app.crear_enlace_persona(pg_temp.u('c8')) as c8,
         app.crear_enlace_persona(pg_temp.u('c7')) as c7,
         app.crear_enlace_piso(pg_temp.u('b1')) as piso_a,
         pg_temp.enlace_sin_persona(pg_temp.u('b1'), 'quirofano') as quirofano_a;
select (app.canjear_enlace((select c1 from tok), pg_temp.u('d1'), 'Tel 1', null)).id;
select (app.canjear_enlace((select c1 from tok), pg_temp.u('d2'), 'Tel 2', null)).id;
select (app.canjear_enlace((select piso_a from tok), pg_temp.u('d3'), 'Piso', null)).id;
select (pg_temp.abrir_sin_persona((select quirofano_a from tok), pg_temp.u('d4'), 'Quirófano', null)).id;
select (app.canjear_enlace((select c8 from tok), pg_temp.u('d8'), 'Tel B', null)).id;
select (app.canjear_enlace((select c7 from tok), pg_temp.u('d7'), 'Tel C', null)).id;
grant execute on all functions in schema pg_temp to public;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert to_regprocedure('app.revocar_sesion(uuid)') is null, 'la versión sin sesión nueva ya no existe';
  assert has_function_privilege('service_role', 'app.revocar_sesion(uuid, uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.revocar_sesion(uuid, uuid)', 'EXECUTE');
  assert has_function_privilege('authenticated', 'app.fn_cerrar_equipos_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.fn_cerrar_equipos_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.fn_cerrar_equipos_de(uuid)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.mantener_accesos_servicio(uuid)', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.mantener_accesos_servicio(uuid)', 'EXECUTE');
  assert has_function_privilege('service_role', 'app.mantener_accesos()', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'app.mantener_accesos()', 'EXECUTE');
  -- Ninguna de las funciones redefinidas usa ya la fecha de Mérida.
  assert not exists (
    select from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.prosrc like '%fecha_merida%'
       and p.proname in ('estado_de_sesion', 'canjear_enlace', 'crear_enlace_persona', 'fn_desbloquear_piso',
                         'mantener_accesos', 'mantener_accesos_servicio', 'revocar_sesion', 'fn_cerrar_equipos_de'));
end $$;

-- ── 1. Zona de la unidad ───────────────────────────────────────────────────────
do $$
begin
  assert app.hoy_del_servicio(pg_temp.u('b2')) > app.hoy_del_servicio(pg_temp.u('b1')), 'B va adelante de A';
  -- c1 termina hoy en A: su teléfono sigue; c9 «terminó» esa misma fecha, que en B ya pasó.
  assert app.estado_de_sesion(pg_temp.s(pg_temp.u('d1'))) = 'vigente', 'c1: hoy en A aún tiene acceso';
  assert app.crear_enlace_persona(pg_temp.u('c1')) is not null, 'c1: enlace nuevo en A';
  assert pg_temp.error_de(format('select app.crear_enlace_persona(%L)', pg_temp.u('c9'))) = 'P0002',
    'c9: en B su fecha ya pasó';
  assert pg_temp.error_de(format('select app.crear_enlace_persona(%L)', pg_temp.u('c2'))) = 'P0002',
    'c2: terminó ayer en A';
end $$;
-- El enlace de c1 se regeneró arriba (y cerró d1 y d2): se vuelven a canjear.
create temp table tok2 as select app.crear_enlace_persona(pg_temp.u('c1')) as c1;
select (app.canjear_enlace((select c1 from tok2), pg_temp.u('d5'), 'Tel 1 bis', null)).id;
select (app.canjear_enlace((select c1 from tok2), pg_temp.u('d6'), 'Tel 2 bis', null)).id;
do $$
begin
  assert app.estado_de_sesion(pg_temp.s(pg_temp.u('d5'))) = 'vigente';
end $$;
-- Un enlace de c9 creado antes de que su fecha pasara ya no canjea en B.
reset role;
insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
values (pg_temp.u('b2'), pg_temp.u('a2'), 'personal', sha256(convert_to('token-c9-801', 'UTF8')), pg_temp.u('c9'));
do $$
begin
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)', 'token-c9-801', pg_temp.u('d9'))) = '28000',
    'c9: canje rechazado en B';
end $$;

-- Computadora del piso de A: c1 (termina hoy en A) entra; c2 (terminó ayer) no; el jefe no.
set local role authenticated;
select pg_temp.como(pg_temp.u('d3'));
do $$
begin
  -- 0802: el PIN de 4 (v1) llega aparte; quien no debe entrar recibe la respuesta de un PIN mal
  -- (o «terminado», solo con su PIN correcto), nunca un error que delate quién es del servicio.
  assert (app.fn_desbloquear_piso(pg_temp.u('c1'), null, '8011')).resultado = 'ok', 'c1 desbloquea el piso';
  perform app.fn_bloquear_ahora();
  assert (app.fn_desbloquear_piso(pg_temp.u('c2'), null, '8011')).resultado = 'incorrecto', 'c2 sin PIN';
  assert (app.fn_desbloquear_piso(pg_temp.u('e1'), null, '8011')).resultado = 'incorrecto', 'el jefe no';
  assert (app.fn_desbloquear_piso(pg_temp.u('c8'), null, '8011')).resultado = 'incorrecto', 'nadie de la vecina';
  assert (app.fn_desbloquear_piso(pg_temp.u('c1'), null, '8011')).resultado = 'ok', 'c1 otra vez';
end $$;
reset role;
do $$
begin
  assert app.estado_de_sesion(pg_temp.s(pg_temp.u('d3'))) = 'vigente';
  assert (pg_temp.s(pg_temp.u('d3'))).personal_declarado_id = pg_temp.u('c1');
end $$;
-- El dispositivo de quirófano de A elige a c1.
set local role authenticated;
select pg_temp.como(pg_temp.u('d4'));
select pg_temp.entrar_al_piso(pg_temp.u('c1'));
reset role;

-- ── 2. Revocar la sesión anterior: solo del mismo servicio ─────────────────────
set local role service_role;
do $$
begin
  assert pg_temp.error_de(format('select app.revocar_sesion(%L, %L)', pg_temp.u('d6'), pg_temp.u('d1'))) = '42501',
    'la sesión nueva debe estar vigente (d1 ya se revocó)';
  -- d8 es de B: la nueva (d5) es de A → no la toca.
  perform app.revocar_sesion(pg_temp.u('d8'), pg_temp.u('d5'));
  -- d6 y d5 son de A → sí.
  perform app.revocar_sesion(pg_temp.u('d6'), pg_temp.u('d5'));
  -- Revocarse a sí misma: nada.
  perform app.revocar_sesion(pg_temp.u('d5'), pg_temp.u('d5'));
  -- Con la cuenta del jefe como «nueva» (entra con su contraseña en ese navegador): la de A no
  -- alcanza una sesión de C; una cuenta inexistente, 42501.
  perform app.revocar_sesion(pg_temp.u('d7'), pg_temp.u('f1'));
  assert pg_temp.error_de(format('select app.revocar_sesion(%L, %L)', pg_temp.u('d7'), pg_temp.u('ff'))) = '42501';
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d8'))).revocada_en is null, 'la vecina sigue';
  assert (pg_temp.s(pg_temp.u('d6'))).revocada_en is not null, 'la anterior del mismo servicio se revoca';
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is null, 'la nueva sigue';
  assert (pg_temp.s(pg_temp.u('d7'))).revocada_en is null, 'la cuenta de A no revoca en C';
end $$;
-- La cuenta del jefe de B sí revoca una sesión de B (d8; c8 abre otro teléfono, da).
set local role service_role;
select app.revocar_sesion(pg_temp.u('d8'), pg_temp.u('f2'));
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d8'))).revocada_en is not null, 'la cuenta de B revoca en B';
end $$;
insert into auth.users (id, is_anonymous) values (pg_temp.u('da'), true);
create temp table tok_b as select app.crear_enlace_persona(pg_temp.u('c8')) as c8;
select (app.canjear_enlace((select c8 from tok_b), pg_temp.u('da'), 'Tel B 2', null)).id;
set local role authenticated;
select pg_temp.como(pg_temp.u('d5'));
do $$
begin
  assert pg_temp.error_de(format('select app.revocar_sesion(%L, %L)', pg_temp.u('d8'), pg_temp.u('d5'))) = '42501',
    'solo el servidor';
end $$;

-- ── 3. Cerrar los equipos de una persona ───────────────────────────────────────
-- Un residente no puede; el jefe de B no alcanza a c1; el jefe de A no alcanza a c8.
do $$
begin
  assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', pg_temp.u('c1'))) = '42501', 'no es jefe';
end $$;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', pg_temp.u('c1'))) = '42501', 'jefe vecino';
end $$;
select pg_temp.como(pg_temp.u('f1'));
do $$
begin
  assert pg_temp.error_de(format('select app.fn_cerrar_equipos_de(%L)', pg_temp.u('c8'))) = '42501', 'persona vecina';
  -- d5 (teléfono), d3 (piso) y d4 (quirófano): tres equipos.
  assert app.fn_cerrar_equipos_de(pg_temp.u('c1')) = 3, 'tres equipos de c1';
  assert app.fn_cerrar_equipos_de(pg_temp.u('c1')) = 0, 'idempotente';
end $$;
reset role;
do $$
begin
  assert (pg_temp.s(pg_temp.u('d5'))).revocada_en is not null, 'el teléfono se cierra';
  assert (pg_temp.s(pg_temp.u('d3'))).revocada_en is null, 'el piso no se revoca';
  assert (pg_temp.s(pg_temp.u('d3'))).personal_declarado_id is null, 'el piso queda sin nombre';
  assert app.estado_de_sesion(pg_temp.s(pg_temp.u('d3'))) = 'bloqueada', 'el piso queda bloqueado';
  assert (pg_temp.s(pg_temp.u('d4'))).revocada_en is null and (pg_temp.s(pg_temp.u('d4'))).personal_declarado_id is null,
    'el de quirófano pierde el nombre';
  assert (pg_temp.s(pg_temp.u('da'))).revocada_en is null and (pg_temp.s(pg_temp.u('d7'))).revocada_en is null,
    'nada de las vecinas';
  assert exists (select from public.eventos_acceso
                  where servicio_id = pg_temp.u('b1') and tipo = 'accesos_cerrados_por_persona'
                    and personal_id = pg_temp.u('c1') and auth_user_id = pg_temp.u('f1'));
  assert exists (select from public.eventos_acceso
                  where servicio_id = pg_temp.u('b1') and tipo = 'terminar_piso' and sesion_id = pg_temp.u('d3'));
  assert not exists (select from public.eventos_acceso
                      where servicio_id <> pg_temp.u('b1') and tipo = 'accesos_cerrados_por_persona'
                        and auth_user_id = pg_temp.u('f1'));
end $$;
-- El jefe de B sí cierra lo de c8.
set local role authenticated;
select pg_temp.como(pg_temp.u('f2'));
do $$
begin
  assert app.fn_cerrar_equipos_de(pg_temp.u('c8')) = 1;
end $$;
reset role;
-- Se vuelve a abrir el teléfono de c8 para la tarea.
create temp table tok3 as select app.crear_enlace_persona(pg_temp.u('c8')) as c8;
select (app.canjear_enlace((select c8 from tok3), pg_temp.u('d0'), 'Tel B bis', null)).id;

-- ── 4. Tarea diaria servicio por servicio ──────────────────────────────────────
-- Teléfonos inactivos 40 días: uno nuevo de A (d9, de c3), d0 de B y d7 de C.
create temp table tok4 as select app.crear_enlace_persona(pg_temp.u('c3')) as c3;
select (app.canjear_enlace((select c3 from tok4), pg_temp.u('d9'), 'Tel A3', null)).id;
update public.sesiones_dispositivo
   set creado_en = now() - interval '40 days', ultimo_uso_en = now() - interval '40 days'
 where id in (pg_temp.u('d9'), pg_temp.u('d0'), pg_temp.u('d7'));
-- c2 (terminó ayer en A) aún tiene un enlace vigente: la tarea lo revoca.
insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, personal_id)
values (pg_temp.u('b1'), pg_temp.u('a1'), 'personal', sha256(convert_to('token-c2-801', 'UTF8')), pg_temp.u('c2'));
-- La tarea de C falla al registrar su evento.
create function pg_temp.romper_c() returns trigger language plpgsql as $$
begin
  if new.servicio_id = pg_temp.u('b3') then
    raise exception 'falla de prueba';
  end if;
  return new;
end $$;
create trigger romper_c before insert on public.eventos_acceso
  for each row execute function pg_temp.romper_c();
do $$
declare
  n integer;
begin
  n := app.mantener_accesos();
  assert n >= 2, format('cerró al menos las de A y B: %s', n);
  assert (pg_temp.s(pg_temp.u('d9'))).revocada_en is not null, 'A: inactiva cerrada';
  assert (pg_temp.s(pg_temp.u('d0'))).revocada_en is not null, 'B: inactiva cerrada';
  assert (pg_temp.s(pg_temp.u('d7'))).revocada_en is null, 'C falló: lo suyo queda como estaba';
  assert exists (select from public.eventos_acceso where sesion_id = pg_temp.u('d9') and tipo = 'sesion_inactiva_cerrada'
                                                     and servicio_id = pg_temp.u('b1'));
  assert exists (select from public.eventos_acceso where sesion_id = pg_temp.u('d0') and tipo = 'sesion_inactiva_cerrada'
                                                     and servicio_id = pg_temp.u('b2'));
  assert (select revocado_en from privado.enlaces_acceso where token_hash = sha256(convert_to('token-c2-801', 'UTF8'))) is not null,
    'A: enlace de quien ya terminó, revocado';
  assert (select revocado_en from privado.enlaces_acceso where token_hash = sha256(convert_to('token-c9-801', 'UTF8'))) is not null,
    'B: con su propio hoy, el enlace de c9 también';
  -- c1 termina hoy en A: su enlace sigue.
  assert exists (select from privado.enlaces_acceso where personal_id = pg_temp.u('c1') and revocado_en is null),
    'A: quien termina hoy conserva su enlace';
  -- Aviso del fin próximo de c3 (y de c1, que termina hoy), solo en A.
  assert exists (select from public.notificaciones where servicio_id = pg_temp.u('b1') and tipo = 'rotante_por_vencer'
                                                     and recurso_id = pg_temp.u('c3'));
  assert not exists (select from public.notificaciones where servicio_id <> pg_temp.u('b1') and tipo = 'rotante_por_vencer'
                                                         and recurso_id in (pg_temp.u('c1'), pg_temp.u('c3')));
end $$;
drop trigger romper_c on public.eventos_acceso;
do $$
begin
  -- Sin la falla, C también se procesa.
  assert app.mantener_accesos() >= 1;
  assert (pg_temp.s(pg_temp.u('d7'))).revocada_en is not null, 'C: ahora sí';
end $$;

rollback;
