-- 0190: las funciones de identidad (jefe, sesion, servicio_id, unidad_id, es_jefe, ambito) pasan
-- de LANGUAGE sql a plpgsql con el mismo cuerpo. Esta prueba compara, en cada caso de sesión, el
-- resultado nuevo contra una copia literal de los cuerpos anteriores (0080/0082/0005), con dos
-- unidades: el jefe y los dispositivos de la vecina no ven nada de esta y viceversa.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

-- ── Cuerpos anteriores (copia literal, como pg_temp) ───────────────────────────
create function pg_temp.jefe_v() returns public.personal language sql stable as $$
  select p.*
    from public.personal p
   where p.auth_user_id = auth.uid() and p.activo
     and (p.tipo = 'jefe'
          or exists (select from public.suplencias_jefatura s
                      where s.personal_id = p.id and s.anulado_en is null
                        and app.fecha_merida(now()) between s.desde and s.hasta))
     and (not p.requiere_segundo_factor
          or exists (select from privado.segundo_factor_sesiones v
                      where v.user_id = auth.uid() and v.sesion_auth = app.sesion_auth_id()
                        and v.verificado_en > now() - interval '12 hours'))
$$;
create function pg_temp.sesion_v() returns public.sesiones_dispositivo language sql stable as $$
  select s.*
    from public.sesiones_dispositivo s
    join public.servicios sv on sv.id = s.servicio_id and sv.activo
   where s.id = auth.uid() and s.revocada_en is null
     and app.estado_de_sesion(s) = 'vigente'
$$;
create function pg_temp.servicio_v() returns uuid language sql stable as $$
  select coalesce((pg_temp.sesion_v()).servicio_id, (pg_temp.jefe_v()).servicio_id) $$;
create function pg_temp.unidad_v() returns uuid language sql stable as $$
  select coalesce((pg_temp.sesion_v()).unidad_id, (pg_temp.jefe_v()).unidad_id) $$;
create function pg_temp.es_jefe_v() returns boolean language sql stable as $$
  select auth.uid() is not null and (pg_temp.jefe_v()).id is not null $$;
create function pg_temp.ambito_v() returns text language sql stable as $$
  select coalesce((pg_temp.sesion_v()).ambito::text, case when pg_temp.es_jefe_v() then 'jefe' end) $$;

-- Compara las seis en el caso actual y devuelve lo que ven (para comprobar el caso).
create function pg_temp.comparar(caso text) returns jsonb language plpgsql as $$
declare
  j_n public.personal := app.jefe();
  j_v public.personal := pg_temp.jefe_v();
  s_n public.sesiones_dispositivo := app.sesion();
  s_v public.sesiones_dispositivo := pg_temp.sesion_v();
begin
  assert (j_n is null) = (j_v is null) and to_jsonb(j_n) is not distinct from to_jsonb(j_v), caso || ': jefe';
  assert (s_n is null) = (s_v is null) and to_jsonb(s_n) is not distinct from to_jsonb(s_v), caso || ': sesion';
  assert (app.jefe() is null) = (pg_temp.jefe_v() is null), caso || ': jefe nulo';
  assert app.servicio_id() is not distinct from pg_temp.servicio_v(), caso || ': servicio_id';
  assert app.unidad_id() is not distinct from pg_temp.unidad_v(), caso || ': unidad_id';
  assert app.es_jefe() is not distinct from pg_temp.es_jefe_v(), caso || ': es_jefe';
  assert app.ambito() is not distinct from pg_temp.ambito_v(), caso || ': ambito';
  return jsonb_build_object('servicio', app.servicio_id(), 'ambito', app.ambito(), 'es_jefe', app.es_jefe(),
                            'jefe', (app.jefe()).nombre_completo);
end $$;

create function pg_temp.como(usuario uuid, sesion uuid default null) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true),
         set_config('request.jwt.claims', case when usuario is null then '' else
           jsonb_build_object('sub', usuario, 'session_id', sesion)::text end, true) $$;

-- ── Datos: dos unidades ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre) values
  ('00000000-0000-0000-0000-0000000190a1', 'Hospital identidad A'),
  ('00000000-0000-0000-0000-0000000190a2', 'Hospital identidad B');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000190b1', '00000000-0000-0000-0000-0000000190a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000190b2', '00000000-0000-0000-0000-0000000190a2', 'Ortopedia B', 'ortopedia');
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000190f1', false), ('00000000-0000-0000-0000-0000000190f2', false),
  ('00000000-0000-0000-0000-0000000190f3', false),
  ('00000000-0000-0000-0000-0000000190d1', true), ('00000000-0000-0000-0000-0000000190d2', true),
  ('00000000-0000-0000-0000-0000000190d3', true), ('00000000-0000-0000-0000-0000000190d4', true);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id, requiere_segundo_factor) values
  ('00000000-0000-0000-0000-0000000190c1', '00000000-0000-0000-0000-0000000190a1', '00000000-0000-0000-0000-0000000190b1',
   'jefe', 'Jefe Identidad A', '00000000-0000-0000-0000-0000000190f1', true),
  ('00000000-0000-0000-0000-0000000190c2', '00000000-0000-0000-0000-0000000190a2', '00000000-0000-0000-0000-0000000190b2',
   'jefe', 'Jefe Identidad B', '00000000-0000-0000-0000-0000000190f2', false),
  ('00000000-0000-0000-0000-0000000190c3', '00000000-0000-0000-0000-0000000190a1', '00000000-0000-0000-0000-0000000190b1',
   'medico_base', 'Suplente Identidad A', '00000000-0000-0000-0000-0000000190f3', false);
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000190c3', '00000000-0000-0000-0000-0000000190a1', '00000000-0000-0000-0000-0000000190b1', '19000003');
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo) values
  ('00000000-0000-0000-0000-0000000190c4', '00000000-0000-0000-0000-0000000190a2', '00000000-0000-0000-0000-0000000190b2',
   'medico_base', 'Base Identidad B');
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula) values
  ('00000000-0000-0000-0000-0000000190c4', '00000000-0000-0000-0000-0000000190a2', '00000000-0000-0000-0000-0000000190b2', '19000004');
insert into privado.enlaces_acceso (id, servicio_id, unidad_id, ambito, token_hash, personal_id) values
  ('00000000-0000-0000-0000-0000000190e1', '00000000-0000-0000-0000-0000000190b1', '00000000-0000-0000-0000-0000000190a1',
   'personal', sha256('prueba-190-a'::bytea), '00000000-0000-0000-0000-0000000190c3'),
  ('00000000-0000-0000-0000-0000000190e2', '00000000-0000-0000-0000-0000000190b2', '00000000-0000-0000-0000-0000000190a2',
   'personal', sha256('prueba-190-b'::bytea), '00000000-0000-0000-0000-0000000190c4');
insert into public.sesiones_dispositivo (id, servicio_id, unidad_id, ambito, enlace_id, personal_declarado_id, nombre_fijo, compartida) values
  ('00000000-0000-0000-0000-0000000190d1', '00000000-0000-0000-0000-0000000190b1', '00000000-0000-0000-0000-0000000190a1',
   'personal', '00000000-0000-0000-0000-0000000190e1', '00000000-0000-0000-0000-0000000190c3', true, false),
  ('00000000-0000-0000-0000-0000000190d2', '00000000-0000-0000-0000-0000000190b2', '00000000-0000-0000-0000-0000000190a2',
   'personal', '00000000-0000-0000-0000-0000000190e2', '00000000-0000-0000-0000-0000000190c4', true, false),
  ('00000000-0000-0000-0000-0000000190d3', '00000000-0000-0000-0000-0000000190b1', '00000000-0000-0000-0000-0000000190a1',
   'personal', '00000000-0000-0000-0000-0000000190e1', null, false, true),
  ('00000000-0000-0000-0000-0000000190d4', '00000000-0000-0000-0000-0000000190b1', '00000000-0000-0000-0000-0000000190a1',
   'personal', '00000000-0000-0000-0000-0000000190e1', '00000000-0000-0000-0000-0000000190c3', true, false);
update public.sesiones_dispositivo set revocada_en = now() where id = '00000000-0000-0000-0000-0000000190d4';

-- ── Casos ─────────────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  assert (select bool_and(p.prolang = (select oid from pg_language where lanname = 'plpgsql') and p.prosecdef
                          and p.provolatile = 's')
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('jefe', 'sesion', 'servicio_id', 'unidad_id', 'es_jefe', 'ambito')
             and p.pronargs = 0), 'plpgsql, security definer y stable';
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('jefe', 'sesion', 'servicio_id', 'unidad_id', 'es_jefe', 'ambito')
             and p.pronargs = 0 and p.proconfig::text like '%search_path=pg_catalog%') = 6, 'search_path fijo';
  assert has_function_privilege('authenticated', 'app.servicio_id()', 'EXECUTE')
     and has_function_privilege('authenticated', 'app.jefe()', 'EXECUTE')
     and not has_function_privilege('anon', 'app.jefe()', 'EXECUTE'), 'grants conservados';

  perform pg_temp.como(null);
  r := pg_temp.comparar('sin sesión');
  assert r ->> 'servicio' is null and r ->> 'ambito' is null and not (r ->> 'es_jefe')::boolean, r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190f1', '00000000-0000-0000-0000-0000000190aa');
  r := pg_temp.comparar('jefe A sin segundo factor verificado');
  assert r ->> 'servicio' is null, r::text;

  insert into privado.segundo_factor_sesiones (sesion_auth, user_id, verificado_en) values
    ('00000000-0000-0000-0000-0000000190aa', '00000000-0000-0000-0000-0000000190f1', now() - interval '13 hours');
  r := pg_temp.comparar('jefe A con verificación vencida');
  assert r ->> 'servicio' is null, r::text;

  update privado.segundo_factor_sesiones set verificado_en = now() where sesion_auth = '00000000-0000-0000-0000-0000000190aa';
  r := pg_temp.comparar('jefe A verificado');
  assert r ->> 'servicio' = '00000000-0000-0000-0000-0000000190b1' and r ->> 'ambito' = 'jefe'
     and r ->> 'jefe' = 'Jefe Identidad A', r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190f2');
  r := pg_temp.comparar('jefe B sin segundo factor requerido');
  assert r ->> 'servicio' = '00000000-0000-0000-0000-0000000190b2' and r ->> 'ambito' = 'jefe', r::text;
  -- La vecina no ve nada de A.
  assert not exists (select from public.servicios where id = '00000000-0000-0000-0000-0000000190b1'
                       and id = app.servicio_id()), 'B no es A';

  perform pg_temp.como('00000000-0000-0000-0000-0000000190f3');
  r := pg_temp.comparar('médico de base sin suplencia');
  assert r ->> 'servicio' is null, r::text;
  insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta) values
    ('00000000-0000-0000-0000-0000000190a1', '00000000-0000-0000-0000-0000000190b1',
     '00000000-0000-0000-0000-0000000190c3', app.fecha_merida(now()), app.fecha_merida(now()) + 1);
  r := pg_temp.comparar('suplente vigente');
  assert r ->> 'servicio' = '00000000-0000-0000-0000-0000000190b1' and (r ->> 'es_jefe')::boolean, r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190d1');
  r := pg_temp.comparar('dispositivo personal de A');
  assert r ->> 'servicio' = '00000000-0000-0000-0000-0000000190b1' and r ->> 'ambito' = 'personal'
     and not (r ->> 'es_jefe')::boolean, r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190d2');
  r := pg_temp.comparar('dispositivo personal de B');
  assert r ->> 'servicio' = '00000000-0000-0000-0000-0000000190b2', r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190d3');
  r := pg_temp.comparar('computadora del piso bloqueada');
  assert r ->> 'servicio' is null, r::text;

  perform pg_temp.como('00000000-0000-0000-0000-0000000190d4');
  r := pg_temp.comparar('dispositivo revocado');
  assert r ->> 'servicio' is null, r::text;

  update public.servicios set activo = false where id = '00000000-0000-0000-0000-0000000190b2';
  perform pg_temp.como('00000000-0000-0000-0000-0000000190d2');
  r := pg_temp.comparar('dispositivo de un servicio inactivo');
  assert r ->> 'servicio' is null, r::text;
end $$;

rollback;
