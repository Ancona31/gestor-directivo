-- Pruebas de 1300: app.estado_de_sesion lee la configuración una vez y contesta lo mismo que antes.
-- Dos unidades: A con los plazos de fábrica y B con los suyos; cada una usa solo su configuración.
--   · app.parametro_de: privada, y con los mismos topes que app.parametro_acceso;
--   · sin sesión, vigente, bloqueada (por tiempo y a mano), vencida, «requiere PIN», «solo esta vez»,
--     cerrada y revocada; rotación terminada, el último día y sin fin; persona dada de baja;
--     computadora del piso; colegiada, proveedor y moderador;
--   · lo que cada sesión alcanza (servicio y ámbito) sigue saliendo de ese estado.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.u(n text) returns uuid
language sql immutable as $$ select ('00000000-0000-0000-0000-0000001300' || n)::uuid $$;
create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.estado(id uuid) returns text
language sql as $$ select app.estado_de_sesion(x) from public.sesiones_dispositivo x where x.id = estado.id $$;
-- Deja la sesión como recién usada hace «hace», con bloqueo y desbloqueo opcionales.
create or replace function pg_temp.poner(sesion uuid, hace interval, bloqueada interval default null,
                                         desbloqueada interval default null) returns text
language plpgsql as $$
begin
  update public.sesiones_dispositivo set creado_en = now() - hace, ultimo_uso_en = now() - hace where id = sesion;
  insert into privado.actividad_sesiones as a (sesion_id, actividad_en, bloqueada_en, desbloqueada_en)
  values (sesion, now() - hace, now() - bloqueada, now() - desbloqueada)
  on conflict (sesion_id) do update set actividad_en = excluded.actividad_en, bloqueada_en = excluded.bloqueada_en,
                                        desbloqueada_en = excluded.desbloqueada_en;
  return pg_temp.estado(sesion);
end $$;

-- ── Datos ──────────────────────────────────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  (pg_temp.u('a1'), 'Hospital de prueba A'), (pg_temp.u('a2'), 'Hospital de prueba B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 'Ortopedia A', 'ortopedia'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  (pg_temp.u('b1'), pg_temp.u('a1'), 4, '{}'),
  (pg_temp.u('b2'), pg_temp.u('a2'), 4, '{"bloqueo_personal_min": 60, "bloqueo_piso_min": 10, "requiere_pin_dias": 5,
    "equipo_cierre_dias": 10, "solo_esta_vez_horas": 2, "sesion_inactiva_dias": 7}');
insert into privado.colegiada_anfitrion (unidad_id, servicio_id) values
  (pg_temp.u('a1'), pg_temp.u('b1')), (pg_temp.u('a2'), pg_temp.u('b2'));
insert into auth.users (id, is_anonymous)
  select pg_temp.u(l || n), true from unnest(array['1', '2']) n, unnest(array['3', '4', '5', '6', '7', '8', '9']) l;
insert into auth.users (id, is_anonymous) select pg_temp.u('f' || n), false from unnest(array['1', '2']) n;
-- En cada unidad n: residente cn (sesiones 3n recordada, 4n «solo esta vez», 9n por enlace), rotante dn
-- (5n), colegiada en (6n), proveedor 0n (7n) y la computadora del piso (8n). Moderador: médico de base
-- con cuenta (fn).
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
select pg_temp.u(v.l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), v.tipo::public.tipo_personal, v.nombre || ' ' || n,
       case when v.tipo = 'medico_base' then pg_temp.u('f' || n) end
  from unnest(array['1', '2']) n,
       (values ('c', 'residente', 'Residente Prueba'), ('d', 'residente', 'Rotante Prueba'),
               ('e', 'colegiada_medico', 'Colegiada Prueba'), ('0', 'proveedor', 'Proveedor Prueba'),
               ('2', 'medico_base', 'Moderador Prueba')) v (l, tipo, nombre);
insert into public.residentes (personal_id, unidad_id, servicio_id, grado, rotante)
select pg_temp.u(l || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'R1', l = 'd'
  from unnest(array['1', '2']) n, unnest(array['c', 'd']) l;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
select pg_temp.u('2' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), '1300000' || n from unnest(array['1', '2']) n;
insert into public.colegiada_miembros (personal_id, unidad_id, servicio_id, tipo, servicio_origen_nombre)
select pg_temp.u('e' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'colegiada_medico', 'Urología'
  from unnest(array['1', '2']) n;
insert into public.proveedores_miembros (personal_id, unidad_id, servicio_id, empresa_nombre)
select pg_temp.u('0' || n), pg_temp.u('a' || n), pg_temp.u('b' || n), 'Empresa de Prueba' from unnest(array['1', '2']) n;
insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
select pg_temp.u('a' || n), pg_temp.u('b' || n), pg_temp.u('2' || n), pg_temp.u('b' || n) from unnest(array['1', '2']) n;
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, personal_declarado_id, nombre_fijo,
                                         compartida, origen, recordado)
select pg_temp.u(v.s || n), pg_temp.u('b' || n), pg_temp.u('a' || n), v.ambito::public.ambito_acceso,
       pg_temp.u(v.p || n), true, false, 'pin', v.recordado
  from unnest(array['1', '2']) n,
       (values ('3', 'personal', 'c', true), ('4', 'personal', 'c', false), ('5', 'personal', 'd', true),
               ('6', 'colegiada', 'e', true), ('7', 'proveedor', '0', true)) v (s, ambito, p, recordado);
select (app.canjear_enlace(app.crear_enlace_piso(pg_temp.u('b' || n)), pg_temp.u('8' || n), 'Piso', null)).id
  from unnest(array['1', '2']) n;
select (app.canjear_enlace(app.crear_enlace_persona(pg_temp.u('c' || n)), pg_temp.u('9' || n), null, null)).id
  from unnest(array['1', '2']) n;
grant execute on all functions in schema pg_temp to public;

-- ── 0. app.parametro_de ────────────────────────────────────────────────────────────────────────
do $$
declare
  c text;
  v text;
  j jsonb;
  s constant uuid := pg_temp.u('b1');
begin
  assert not has_function_privilege('anon', 'app.parametro_de(jsonb, text, integer)', 'EXECUTE')
     and not has_function_privilege('authenticated', 'app.parametro_de(jsonb, text, integer)', 'EXECUTE')
     and not has_function_privilege('service_role', 'app.parametro_de(jsonb, text, integer)', 'EXECUTE'), 'solo por dentro';
  assert not has_function_privilege('authenticated', 'app.estado_de_sesion(public.sesiones_dispositivo)', 'EXECUTE')
     and not has_function_privilege('anon', 'app.estado_de_sesion(public.sesiones_dispositivo)', 'EXECUTE');
  assert (select prosecdef and provolatile = 's' and proconfig = array['search_path=pg_catalog, public, pg_temp']
            from pg_proc where oid = 'app.estado_de_sesion(public.sesiones_dispositivo)'::regprocedure);
  assert app.parametro_de(null, 'bloqueo_personal_min', 15) = 15 and app.parametro_de('{}', 'bloqueo_personal_min', 15) = 15;
  -- Mismos topes que app.parametro_acceso, valor por valor.
  foreach c in array array['sesion_inactiva_dias', 'bloqueo_personal_min', 'bloqueo_piso_min', 'dispositivos_por_persona',
                           'rafaga_minutos', 'rafaga_cambios', 'equipo_cierre_dias', 'requiere_pin_dias', 'solo_esta_vez_horas'] loop
    foreach v in array array['0', '1', '-1', '1.5', '1.0', '100', '101', '240', '241', '365', '366', '1440', '1441',
                             '10000', '10001', '99999', '100000', '"5"', 'null', 'true', '[]', '{}'] loop
      j := jsonb_build_object(c, v::jsonb);
      update public.configuracion_servicio set banderas = j where servicio_id = s;
      assert app.parametro_de(j, c, 7) = app.parametro_acceso(s, c, 7), c || ' = ' || v;
    end loop;
  end loop;
  update public.configuracion_servicio set banderas = '{}' where servicio_id = s;
end $$;

-- ── 1. Estado por estado, en las dos unidades (A de fábrica, B con sus plazos) ─────────────────
do $$
declare
  hoy date;
  r public.sesiones_dispositivo;
  n text;
  x text;
begin
  assert app.estado_de_sesion(null) = 'cerrada', 'sin sesión';
  -- Recordada: vigente → bloqueada por tiempo → requiere PIN → cerrada.
  assert pg_temp.poner(pg_temp.u('31'), '0') = 'vigente';
  assert pg_temp.poner(pg_temp.u('31'), '14 minutes') = 'vigente' and pg_temp.poner(pg_temp.u('31'), '16 minutes') = 'bloqueada';
  assert pg_temp.poner(pg_temp.u('31'), '29 days') = 'bloqueada' and pg_temp.poner(pg_temp.u('31'), '31 days') = 'requiere_pin';
  assert pg_temp.poner(pg_temp.u('31'), '179 days') = 'requiere_pin' and pg_temp.poner(pg_temp.u('31'), '181 days') = 'cerrada';
  assert pg_temp.poner(pg_temp.u('32'), '16 minutes') = 'vigente' and pg_temp.poner(pg_temp.u('32'), '61 minutes') = 'bloqueada';
  assert pg_temp.poner(pg_temp.u('32'), '6 days') = 'requiere_pin' and pg_temp.poner(pg_temp.u('32'), '11 days') = 'cerrada';
  -- «Solo esta vez»: se cierra por horas desde que se creó, aunque se siga usando.
  assert pg_temp.poner(pg_temp.u('41'), '11 hours') = 'bloqueada' and pg_temp.poner(pg_temp.u('41'), '13 hours') = 'cerrada';
  assert pg_temp.poner(pg_temp.u('42'), '1 hour') = 'vigente' and pg_temp.poner(pg_temp.u('42'), '3 hours') = 'cerrada';
  -- Por enlace: el plazo de inactividad.
  assert pg_temp.poner(pg_temp.u('91'), '29 days') = 'bloqueada' and pg_temp.poner(pg_temp.u('91'), '31 days') = 'cerrada';
  assert pg_temp.poner(pg_temp.u('92'), '6 days') = 'bloqueada' and pg_temp.poner(pg_temp.u('92'), '8 days') = 'cerrada';

  foreach n in array array['1', '2'] loop
    -- Bloqueada a mano; desbloqueada después, vigente.
    assert pg_temp.poner(pg_temp.u('3' || n), '0', '1 minute') = 'bloqueada';
    assert pg_temp.poner(pg_temp.u('3' || n), '0', '2 minutes', '1 minute') = 'vigente';
    -- Colegiada y proveedor: las mismas reglas de una persona.
    foreach x in array array['6', '7'] loop
      assert pg_temp.poner(pg_temp.u(x || n), '0') = 'vigente' and pg_temp.poner(pg_temp.u(x || n), '2 hours') = 'bloqueada'
         and pg_temp.poner(pg_temp.u(x || n), '200 days') = 'cerrada', x || n;
    end loop;
    -- Rotación: sin fin y el último día, vigente; al día siguiente, cerrada.
    hoy := app.hoy_del_servicio(pg_temp.u('b' || n));
    assert pg_temp.poner(pg_temp.u('5' || n), '0') = 'vigente';
    update public.residentes set fin_rotacion = hoy where personal_id = pg_temp.u('d' || n);
    assert pg_temp.estado(pg_temp.u('5' || n)) = 'vigente';
    update public.residentes set fin_rotacion = hoy - 1 where personal_id = pg_temp.u('d' || n);
    assert pg_temp.estado(pg_temp.u('5' || n)) = 'cerrada';
    assert pg_temp.poner(pg_temp.u('3' || n), '0') = 'vigente', 'el fin de una persona no toca a otra';

    -- Computadora del piso: bloqueada sin nadie; con alguien, vigente y luego bloqueada por tiempo;
    -- si a esa persona se le acabó la rotación, bloqueada (no cerrada).
    assert pg_temp.poner(pg_temp.u('8' || n), '0') = 'bloqueada';
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.u('c' || n) where id = pg_temp.u('8' || n);
    assert pg_temp.estado(pg_temp.u('8' || n)) = 'bloqueada', 'declarada, sin PIN';
    assert pg_temp.poner(pg_temp.u('8' || n), '0', null, '0') = 'vigente';
    assert pg_temp.poner(pg_temp.u('8' || n), '5 minutes', null, '5 minutes')
           = case n when '1' then 'bloqueada' else 'vigente' end, 'cada unidad, su plazo';
    assert pg_temp.poner(pg_temp.u('8' || n), '11 minutes', null, '11 minutes') = 'bloqueada';
    update public.sesiones_dispositivo set personal_declarado_id = pg_temp.u('d' || n) where id = pg_temp.u('8' || n);
    assert pg_temp.poner(pg_temp.u('8' || n), '0', null, '0') = 'bloqueada', 'rotación terminada';
  end loop;
  -- Sin fila de configuración, los plazos de fábrica.
  select * into r from public.sesiones_dispositivo where id = pg_temp.u('32');
  r.servicio_id := pg_temp.u('ff');
  perform pg_temp.poner(pg_temp.u('32'), '16 minutes');
  r.creado_en := now() - interval '16 minutes';
  r.ultimo_uso_en := r.creado_en;
  assert pg_temp.estado(pg_temp.u('32')) = 'vigente' and app.estado_de_sesion(r) = 'bloqueada';
end $$;

-- ── 2. Lo que alcanza cada quien ───────────────────────────────────────────────────────────────
do $$
declare
  n text;
begin
  foreach n in array array['1', '2'] loop
    perform pg_temp.poner(pg_temp.u(s || n), '0') from unnest(array['3', '6', '7']) s;
  end loop;
end $$;
set local role authenticated;
do $$
declare
  n text;
begin
  foreach n in array array['1', '2'] loop
    perform pg_temp.como(pg_temp.u('3' || n));
    assert app.servicio_id() = pg_temp.u('b' || n) and app.ambito() = 'personal', 'residente de su unidad';
    assert (select count(*) from public.camas where servicio_id <> pg_temp.u('b' || n)) = 0;
    perform pg_temp.como(pg_temp.u('5' || n));
    assert app.servicio_id() is null and app.ambito() is null, 'rotación terminada: sin acceso';
    perform pg_temp.como(pg_temp.u('6' || n));
    assert app.servicio_id() is null and app.ambito() = 'colegiada';
    perform pg_temp.como(pg_temp.u('7' || n));
    assert app.servicio_id() is null and app.ambito() = 'proveedor';
    -- Moderador con cuenta y sin equipo: modera la suya, sin ser del piso.
    perform pg_temp.como(pg_temp.u('f' || n));
    assert app.es_moderador() and app.servicio_id() is null and not app.es_jefe();
  end loop;
  perform pg_temp.como(null);
  assert app.servicio_id() is null and app.ambito() is null and not app.es_moderador(), 'sin usuario';
  perform pg_temp.como(pg_temp.u('ff'));
  assert app.servicio_id() is null and app.ambito() is null, 'usuario sin sesión (anónimo)';
end $$;
reset role;

-- ── 3. Persona dada de baja y sesión revocada ──────────────────────────────────────────────────
update public.personal set activo = false where id in (pg_temp.u('c1'), pg_temp.u('e1'), pg_temp.u('01'), pg_temp.u('21'));
do $$
begin
  assert pg_temp.estado(pg_temp.u('31')) = 'cerrada' and pg_temp.estado(pg_temp.u('61')) = 'cerrada'
     and pg_temp.estado(pg_temp.u('71')) = 'cerrada', 'la baja cierra sus equipos';
  assert pg_temp.estado(pg_temp.u('32')) = 'vigente' and pg_temp.estado(pg_temp.u('62')) = 'vigente'
     and pg_temp.estado(pg_temp.u('72')) = 'vigente', 'en la vecina no pasa nada';
end $$;
update public.sesiones_dispositivo set revocada_en = now() where id = pg_temp.u('32');
set local role authenticated;
do $$
begin
  perform pg_temp.como(pg_temp.u('31'));
  assert app.servicio_id() is null and app.ambito() is null, 'dada de baja';
  perform pg_temp.como(pg_temp.u('f1'));
  assert not app.es_moderador(), 'moderador dado de baja';
  perform pg_temp.como(pg_temp.u('f2'));
  assert app.es_moderador();
  perform pg_temp.como(pg_temp.u('32'));
  assert app.servicio_id() is null and app.ambito() is null, 'revocada';
end $$;
reset role;
rollback;
