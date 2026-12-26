-- Pruebas de 0050 (enlace por persona): el jefe crea, regenera y revoca el enlace de cada
-- persona; el canje liga el dispositivo a ESA persona (sin "elige tu nombre"); la baja cierra
-- solo sus dispositivos; los enlaces compartidos no tocan los personales; todo auditado sin la
-- huella. La concurrencia está en concurrencia_acceso.sh (f–i).
begin;
set constraints all immediate;
-- Alta de personal en dos sentencias (persona y datos propios): se comprueba al confirmar (0171).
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

insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000000a1', 'Hospital de prueba A'),
  ('00000000-0000-0000-0000-0000000000a2', 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000f1', false), ('00000000-0000-0000-0000-0000000000f2', false);
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000000d' || n)::uuid, true from generate_series(1, 8) n;
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000000f1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000000f2'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Uno', null),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Dos', null),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', 'residente', 'Residente de B', null);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R2');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b2', null, 'R3');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, activo) values
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'residente', 'Residente Inactivo', false);
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', null, 'R4');

create temp table t (nombre text primary key, valor text);
grant execute on all functions in schema pg_temp to public;
grant select, insert on t to authenticated;

-- ── El jefe crea enlaces; nadie más ────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
insert into t values
  ('uno', app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e1')),
  ('dos', app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e2'));
do $$
begin
  assert (select valor from t where nombre = 'uno') ~ '^[A-Za-z0-9_-]{43}$', 'token de 43 caracteres';
  assert pg_temp.error_de($q$select app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e4')$q$) = 'P0002',
    'persona inactiva';
  assert pg_temp.error_de($q$select app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e3')$q$) = 'P0002',
    'persona de otro servicio';
  assert pg_temp.error_de($q$select app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000c1')$q$) = '22023',
    'el jefe no tiene enlace';
  assert (select count(*) from app.enlaces_del_personal()) = 2;
  -- El jefe nunca ve la huella
  assert pg_temp.error_de($q$select * from privado.enlaces_acceso$q$) = '42501';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000f2');
do $$
begin
  assert (select count(*) from app.enlaces_del_personal()) = 0, 'B no ve los enlaces de A';
  assert app.fn_revocar_enlace_persona('00000000-0000-0000-0000-0000000000e1') = 0, 'B no revoca a A';
end $$;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de($q$select app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e1')$q$) = '42501';
  assert pg_temp.error_de($q$select * from app.enlaces_del_personal()$q$) = '42501';
end $$;

-- ── Canje: el dispositivo queda ligado a su persona ────────────────────────────
reset role;
select (app.canjear_enlace((select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-0000000000d1', 'Nav 1', null)).id;
select (app.canjear_enlace((select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-0000000000d2', 'Nav 2', null)).id;
select (app.canjear_enlace((select valor from t where nombre = 'dos'), '00000000-0000-0000-0000-0000000000d3', 'Nav 3', null)).id;
-- Dispositivo compartido de quirófano: sigue eligiendo nombre
select (app.canjear_enlace(app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'quirofano'),
          '00000000-0000-0000-0000-0000000000d4', 'Nav Q', null)).id;
do $$
begin
  assert (select count(*) from public.sesiones_dispositivo
           where personal_declarado_id = '00000000-0000-0000-0000-0000000000e1' and nombre_fijo) = 2,
    'las dos sesiones nacen con su persona';
  assert (select nombre_fijo from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000000d4') = false;
  assert pg_temp.error_de($q$update public.sesiones_dispositivo set personal_declarado_id = '00000000-0000-0000-0000-0000000000e2'
                             where id = '00000000-0000-0000-0000-0000000000d1'$q$) = 'P0001', 'nombre fijo';
  assert pg_temp.error_de($q$update public.sesiones_dispositivo set nombre_fijo = false
                             where id = '00000000-0000-0000-0000-0000000000d1'$q$) = 'P0001', 'la marca no se quita';
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000d1');
do $$
begin
  assert app.personal_declarado() = '00000000-0000-0000-0000-0000000000e1';
  assert pg_temp.error_de($q$select app.declarar_personal('00000000-0000-0000-0000-0000000000e2')$q$) = '42501',
    'un dispositivo personal no elige otro nombre';
  assert pg_temp.error_de($q$select app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e1')$q$) = '42501',
    'un dispositivo no crea enlaces';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000000d4');
select app.declarar_personal('00000000-0000-0000-0000-0000000000e1');

-- ── Regenerar: solo cae el enlace anterior de esa persona ──────────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
insert into t values ('uno_nuevo', app.fn_crear_enlace_persona('00000000-0000-0000-0000-0000000000e1'));
-- Un enlace compartido nuevo no toca los personales
reset role;
select app.crear_enlace('00000000-0000-0000-0000-0000000000b1', 'kiosko') is not null;
do $$
begin
  assert (select count(*) from public.sesiones_dispositivo
           where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2')
             and revocada_en is not null) = 2, 'los dispositivos del enlace anterior quedan fuera';
  assert (select revocada_en is null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000000d3'),
    'la otra persona sigue dentro';
  assert (select revocada_en is null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000000d4'),
    'el quirófano sigue dentro';
  assert (select count(*) from privado.enlaces_acceso
           where personal_id = '00000000-0000-0000-0000-0000000000e1' and revocado_en is null) = 1;
  assert (select count(*) from privado.enlaces_acceso
           where personal_id is not null and revocado_en is null) = 2, 'el kiosko no revocó enlaces personales';
end $$;
-- El token viejo ya no sirve; el nuevo sí
do $$
begin
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)',
           (select valor from t where nombre = 'uno'), '00000000-0000-0000-0000-0000000000d5')) = '28000';
end $$;
select (app.canjear_enlace((select valor from t where nombre = 'uno_nuevo'), '00000000-0000-0000-0000-0000000000d6', null, null)).id;

-- ── Caducidad: apagada por omisión; con la bandera, un enlace viejo ya no canjea ──
reset role;
select pg_temp.como(null);
insert into t values ('viejo', app.crear_enlace_persona('00000000-0000-0000-0000-0000000000e2'));
update privado.enlaces_acceso set creado_en = now() - interval '40 days'
 where personal_id = '00000000-0000-0000-0000-0000000000e2' and revocado_en is null;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000000d9', true);
do $$
begin
  assert app.caducidad_enlace('00000000-0000-0000-0000-0000000000b1') > interval '100 years', 'apagada';
  update public.configuracion_servicio set banderas = banderas || '{"enlace_caducidad_dias": 30}'
   where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)',
           (select valor from t where nombre = 'viejo'), '00000000-0000-0000-0000-0000000000d9')) = '28000',
    'encendida a 30 días: el enlace de 40 días ya no canjea';
  update public.configuracion_servicio set banderas = banderas - 'enlace_caducidad_dias'
   where servicio_id = '00000000-0000-0000-0000-0000000000b1';
  perform app.canjear_enlace((select valor from t where nombre = 'viejo'),
                             '00000000-0000-0000-0000-0000000000d9', null, null);
end $$;
update public.sesiones_dispositivo set revocada_en = now() where id = '00000000-0000-0000-0000-0000000000d9';
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');

-- ── Revocar ────────────────────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000000f1');
do $$
begin
  assert (select dispositivos from app.enlaces_del_personal()
           where personal_id = '00000000-0000-0000-0000-0000000000e1') = 1;
  assert app.fn_revocar_enlace_persona('00000000-0000-0000-0000-0000000000e1') = 1, 'cierra su dispositivo';
  assert app.fn_revocar_enlace_persona('00000000-0000-0000-0000-0000000000e1') = 0, 'ya no tiene enlace';
  assert (select count(*) from app.enlaces_del_personal()) = 1;
end $$;

-- ── Baja: fuera su enlace y todos sus dispositivos; nadie más ──────────────────
update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000000e2';
reset role;
do $$
begin
  assert (select revocada_en is not null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000000d3');
  assert not exists (select from privado.enlaces_acceso
                      where personal_id = '00000000-0000-0000-0000-0000000000e2' and revocado_en is null);
  assert pg_temp.error_de(format('select app.canjear_enlace(%L, %L, null, null)',
           (select valor from t where nombre = 'dos'), '00000000-0000-0000-0000-0000000000d7')) = '28000';
end $$;
-- La baja del residente uno cierra también el quirófano donde eligió su nombre
update public.personal set activo = false where id = '00000000-0000-0000-0000-0000000000e1';
do $$
begin
  assert (select revocada_en is not null from public.sesiones_dispositivo where id = '00000000-0000-0000-0000-0000000000d4');
end $$;

-- ── Bitácora: quién creó y revocó, sin la huella ───────────────────────────────
do $$
begin
  assert (select count(*) from auditoria.cambios
           where tabla = 'privado.enlaces_acceso' and operacion = 'I' and ambito = 'jefe'
             and personal_declarado_id = '00000000-0000-0000-0000-0000000000c1') >= 3;
  assert exists (select from auditoria.cambios
                  where tabla = 'privado.enlaces_acceso' and operacion = 'U' and 'revocado_en' = any (campos));
  assert not exists (select from auditoria.cambios
                      where tabla = 'privado.enlaces_acceso'
                        and (coalesce(despues, '{}') ? 'token_hash' or coalesce(antes, '{}') ? 'token_hash'));
end $$;

rollback;
