-- Pruebas de 0221: «Egresos de hoy» del censo (app.egresos_de_hoy) y quién registró el egreso.
-- Desde el último corte (de 07:00 a 07:00, 1376) en la zona de la unidad; excluye el registro inválido; hora real y
-- marca «registrado después»; quién lo registró lo pone el disparador (el cliente no lo escribe).
-- Dos unidades: la vecina no ve ni toca nada.
--
-- Sin depender de la hora del día: la unidad A usa una zona fija (Etc/GMT±N) en la que
-- ahora son las 12:00 (12:00 a 12:59), así el último corte fue hace 5 h y el que sigue es en 19, a
-- cualquier hora en que se corra. En la C ahora son las 02:00. La vecina B está en Tijuana: ahí solo se mira lo que
-- egresa ahora. Cada una nace con su zona: con pacientes ya no se cambia. Todo lo demás es relativo a now() y en el pasado.
begin;
\ir lib/computadora_del_piso.sql
-- Las unidades de esta prueba viven en zonas fijas, fuera de las de México (1352).
drop trigger if exists zona_de_mexico on public.unidades;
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
create or replace function pg_temp.ingresar(nombre text, nss text, hace interval, cama text default null) returns uuid
language sql as $$
  select (app.fn_ingresar_paciente(p_diagnostico_cie10 => 'T14.2', p_clave_idempotencia => gen_random_uuid(), p_nombre_completo => 'Paciente ' || nombre,
    p_via_ingreso => 'urgencias', p_nss => nss, p_agregado => '1M2000OR', p_diagnostico_texto => 'Fractura de olécranon',
    p_cama => cama, p_requiere_protocolo => false, p_ingreso_en => now() - hace,
    p_comorbilidades => '{}', p_sin_alergias_conocidas => true, p_anticoagulante => false) ->> 'estancia_id')::uuid
$$;
-- Zona fija en la que ahora es mediodía: UTC+(12 − hora UTC), de −11 a +12.
create or replace function pg_temp.zona_mediodia() returns text
language sql as $$
  select case when n > 0 then 'Etc/GMT-' || n when n < 0 then 'Etc/GMT+' || -n else 'Etc/GMT' end
    from (select 12 - extract(hour from now() at time zone 'UTC')::integer as n) x
$$;
-- Y en la que ahora son las 02:00.
create or replace function pg_temp.zona_madrugada() returns text
language sql as $$
  select case when n > 0 then 'Etc/GMT-' || n when n < 0 then 'Etc/GMT+' || -n else 'Etc/GMT' end
    from (select case when 2 - h < -12 then 26 - h else 2 - h end as n
            from (select extract(hour from now() at time zone 'UTC')::integer as h) y) x
$$;
create or replace function pg_temp.ids(r jsonb) returns uuid[]
language sql as $$ select coalesce(array_agg((x ->> 'estancia_id')::uuid order by x ->> 'egreso_en'), '{}')
                     from jsonb_array_elements(r -> 'egresos') x $$;

-- ── Datos: dos unidades y una de madrugada ────────────────────────────────────────────────────────
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000221a1', 'Hospital egresos A', pg_temp.zona_mediodia()),
  ('00000000-0000-0000-0000-0000000221a2', 'Hospital egresos B', 'America/Tijuana'),
  ('00000000-0000-0000-0000-0000000221a3', 'Hospital egresos C', pg_temp.zona_madrugada());
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000221b1', '00000000-0000-0000-0000-0000000221a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000221b2', '00000000-0000-0000-0000-0000000221a2', 'Ortopedia B', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000221b3', '00000000-0000-0000-0000-0000000221a3', 'Ortopedia C', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables, banderas) values
  ('00000000-0000-0000-0000-0000000221b1', '00000000-0000-0000-0000-0000000221a1', 10, '{}'),
  ('00000000-0000-0000-0000-0000000221b2', '00000000-0000-0000-0000-0000000221a2', 10, '{}'),
  ('00000000-0000-0000-0000-0000000221b3', '00000000-0000-0000-0000-0000000221a3', 10, '{}');
insert into auth.users (id, is_anonymous)
  select ('00000000-0000-0000-0000-0000000221d' || n)::uuid, true from generate_series(1, 4) n;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000221f1', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000221c1', '00000000-0000-0000-0000-0000000221a1', '00000000-0000-0000-0000-0000000221b1', 'residente', 'Residente Egresos A', null),
  ('00000000-0000-0000-0000-0000000221c2', '00000000-0000-0000-0000-0000000221a2', '00000000-0000-0000-0000-0000000221b2', 'residente', 'Residente Egresos B', null),
  ('00000000-0000-0000-0000-0000000221c3', '00000000-0000-0000-0000-0000000221a3', '00000000-0000-0000-0000-0000000221b3', 'residente', 'Residente Egresos C', null),
  ('00000000-0000-0000-0000-0000000221c0', '00000000-0000-0000-0000-0000000221a1', '00000000-0000-0000-0000-0000000221b1', 'jefe', 'Jefe Egresos A', '00000000-0000-0000-0000-0000000221f1');
insert into public.residentes (personal_id, unidad_id, servicio_id, matricula, grado) values
  ('00000000-0000-0000-0000-0000000221c1', '00000000-0000-0000-0000-0000000221a1', '00000000-0000-0000-0000-0000000221b1', null, 'R2'),
  ('00000000-0000-0000-0000-0000000221c2', '00000000-0000-0000-0000-0000000221a2', '00000000-0000-0000-0000-0000000221b2', null, 'R3'),
  ('00000000-0000-0000-0000-0000000221c3', '00000000-0000-0000-0000-0000000221a3', '00000000-0000-0000-0000-0000000221b3', null, 'R3');
create temp table tok as select app.crear_enlace_piso('00000000-0000-0000-0000-0000000221b1') as a,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000221b2') as b,
                                app.crear_enlace_piso('00000000-0000-0000-0000-0000000221b3') as c;
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000221d1', null, null)).id;
select (app.canjear_enlace((select b from tok), '00000000-0000-0000-0000-0000000221d2', null, null)).id;
select (app.canjear_enlace((select c from tok), '00000000-0000-0000-0000-0000000221d4', null, null)).id;
-- La computadora del piso de A, sin nombre declarado.
select (app.canjear_enlace((select a from tok), '00000000-0000-0000-0000-0000000221d3', null, null)).id;
grant execute on all functions in schema pg_temp to public;
grant select, insert, update on k to authenticated, service_role;

-- ── 0. Privilegios ─────────────────────────────────────────────────────────────
do $$
begin
  assert has_function_privilege('authenticated', 'app.egresos_de_hoy()', 'EXECUTE');
  assert not has_function_privilege('anon', 'app.egresos_de_hoy()', 'EXECUTE');
  assert not has_function_privilege('service_role', 'app.egresos_de_hoy()', 'EXECUTE');
  assert (select prosecdef from pg_proc where oid = 'app.egresos_de_hoy()'::regprocedure);
  -- Quién lo registró: solo el disparador lo escribe.
  assert not has_column_privilege('authenticated', 'public.estancias', 'egreso_registrado_por', 'UPDATE');
  assert not has_column_privilege('authenticated', 'public.estancias', 'egreso_registrado_por', 'INSERT');
  assert has_column_privilege('authenticated', 'public.estancias', 'egreso_registrado_por', 'SELECT');
  assert (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.estancias'::regclass);
end $$;

-- Sin sesión, nada.
set local role authenticated;
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.egresos_de_hoy()') like '42501:%';
end $$;

-- ── 1. Residente de A: egresos de hoy, de ayer y un registro inválido ──────────
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000221c1');
do $$
declare r jsonb; x jsonb;
begin
  perform pg_temp.guardar('ahora', pg_temp.ingresar('Ahora', '2210000001', interval '2 days'));
  -- Con su cama desde el ingreso (0250: la cama no se escribe directo; 0253: asignarla ahora
  -- impediría declarar su egreso hace 3 h).
  perform pg_temp.guardar('tarde', pg_temp.ingresar('Tarde', '2210000002', interval '2 days', '301'));
  perform pg_temp.guardar('ayer', pg_temp.ingresar('Ayer', '2210000003', interval '2 days'));
  perform pg_temp.guardar('invalido', pg_temp.ingresar('Invalido', '2210000004', interval '1 minute'));
  perform pg_temp.guardar('sigue', pg_temp.ingresar('Sigue', '2210000005', interval '2 days'));

  r := app.egresos_de_hoy();
  assert jsonb_array_length(r -> 'egresos') = 0, 'nadie ha egresado: ' || r::text;
  -- Desde el último corte de la zona de la unidad (aquí, mediodía): de 07:00 a 07:00.
  assert (r ->> 'desde')::timestamptz <= now() and (r ->> 'hasta')::timestamptz > now();
  assert (r ->> 'hasta')::timestamptz - (r ->> 'desde')::timestamptz = interval '24 hours';
  assert (r ->> 'dia')::date = (now() at time zone pg_temp.zona_mediodia())::date;
  assert ((r ->> 'desde')::timestamptz at time zone pg_temp.zona_mediodia())::time = time '07:00';

  perform app.fn_egresar_censo(pg_temp.k('ahora'), 'alta', 'propios_medios');
  perform app.fn_egresar_censo(pg_temp.k('tarde'), 'defuncion', p_egreso_en => now() - interval '3 hours');
  -- Hoy con hora real de hace 13 h (antes del corte, ayer): sale, marcado aparte
  -- («registrado hoy, salió ayer»; auditoría de cierre de Piso, hallazgo 7).
  perform app.fn_egresar_censo(pg_temp.k('ayer'), 'traslado', 'ambulancia', p_destino => 'HGR de prueba',
                               p_egreso_en => now() - interval '13 hours');
  -- Registro inválido (anulado por quien lo ingresó): no sale aunque tenga egreso hoy.
  perform app.fn_anular_ingreso(pg_temp.k('invalido'), 'Paciente equivocado de prueba');
  assert (select egreso_tipo from public.estancias where id = pg_temp.k('invalido')) = 'registro_invalido';

  r := app.egresos_de_hoy();
  assert pg_temp.ids(r) = array[pg_temp.k('ayer'), pg_temp.k('tarde'), pg_temp.k('ahora')],
    'por hora real: ' || r::text;
  x := r -> 'egresos' -> 0;
  assert (x ->> 'salio_antes')::boolean and (x ->> 'registrado_despues')::boolean, x::text;
  assert x ->> 'egreso_destino' = 'HGR de prueba';
  assert (x ->> 'egreso_en')::timestamptz < (r ->> 'desde')::timestamptz;
  r := jsonb_set(r, '{egresos}', (r -> 'egresos') - 0);
  assert not exists (select from jsonb_array_elements(r -> 'egresos') y where (y ->> 'salio_antes')::boolean);
  x := r -> 'egresos' -> 0;
  assert x ->> 'cama' = '301' and x ->> 'nombre' = 'Paciente Tarde' and x ->> 'nss' = '2210000002', x::text;
  assert x ->> 'egreso_tipo' = 'defuncion' and x -> 'egreso_medio' = 'null'::jsonb;
  assert (x ->> 'egreso_en')::timestamptz = now() - interval '3 hours', 'la hora real';
  assert (x ->> 'egreso_capturado_en')::timestamptz = now() and (x ->> 'registrado_despues')::boolean;
  assert x -> 'diagnostico' ->> 'texto' = 'Fractura de olécranon';
  assert x -> 'registrado_por' ->> 'id' = '00000000-0000-0000-0000-0000000221c1'
     and x -> 'registrado_por' ->> 'nombre' = 'Residente Egresos A', x::text;
  x := r -> 'egresos' -> 1;
  assert x ->> 'egreso_tipo' = 'alta' and x ->> 'egreso_medio' = 'propios_medios';
  assert not (x ->> 'registrado_despues')::boolean;
  -- El cliente no escribe quién lo registró.
  assert pg_temp.error_de(format($q$update public.estancias set egreso_registrado_por = null where id = %L$q$,
                                 pg_temp.k('ahora'))) like '42501:%';
end $$;

-- Una computadora del piso donde no ha entrado nadie no egresa (nadie captura a nombre de nadie);
-- con alguien, el egreso sale a su nombre.
select pg_temp.como('00000000-0000-0000-0000-0000000221d3');
do $$
begin
  assert pg_temp.error_de(format($q$select app.fn_egresar_censo(%L, 'alta_voluntaria', 'propios_medios')$q$,
                                 pg_temp.k('sigue'))) like '42501: Sin sesión%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
do $$
declare r jsonb;
begin
  perform app.fn_egresar_censo(pg_temp.k('sigue'), 'alta_voluntaria', 'propios_medios');
  r := app.egresos_de_hoy();
  assert jsonb_array_length(r -> 'egresos') = 4, r::text;
  assert (select x -> 'registrado_por' ->> 'id' from jsonb_array_elements(r -> 'egresos') x
           where x ->> 'estancia_id' = pg_temp.k('sigue')::text) = '00000000-0000-0000-0000-0000000221c1';
end $$;

-- Deshacer el egreso borra quién lo registró; volver a egresar lo vuelve a poner.
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
do $$
declare e public.estancias;
begin
  e := app.fn_deshacer_egreso(pg_temp.k('ahora'));
  assert e.egreso_en is null and e.egreso_registrado_por is null, e::text;
  assert jsonb_array_length(app.egresos_de_hoy() -> 'egresos') = 3;
  perform app.fn_egresar_censo(pg_temp.k('ahora'), 'alta', 'propios_medios');
  assert (select egreso_registrado_por from public.estancias where id = pg_temp.k('ahora'))
         = '00000000-0000-0000-0000-0000000221c1';
end $$;

-- El jefe ve la misma lista.
select pg_temp.como('00000000-0000-0000-0000-0000000221f1');
do $$
begin
  assert jsonb_array_length(app.egresos_de_hoy() -> 'egresos') = 4;
  -- La entrega de guardia lee los de la guardia que se entrega (0331: de las 07:00 del día
  -- anterior al corte a las 07:00 del corte). El egreso de ahora está si aún no son las 07:00 del
  -- corte; de 07:00 a 19:00 es de la guardia entrante (la siguiente entrega).
  assert (app.egresos_de_la_guardia() ->> 'desde')::timestamptz = (select desde from app.periodo_de_la_entrega());
  assert (app.egresos_de_la_guardia() ->> 'hasta')::timestamptz = (select hasta from app.periodo_de_la_entrega());
  assert (pg_temp.k('ahora') = any (pg_temp.ids(app.egresos_de_la_guardia())))
         = (now() < (select hasta from app.periodo_de_la_entrega()));
end $$;

-- ── 2. La vecina (B): su lista, vacía; no ve ni toca nada de A ─────────────────
select pg_temp.como('00000000-0000-0000-0000-0000000221d2');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000221c2');
do $$
declare r jsonb;
begin
  perform pg_temp.guardar('vecina', pg_temp.ingresar('Vecina', '2210000009', interval '1 day'));
  perform app.fn_egresar_censo(pg_temp.k('vecina'), 'alta', 'propios_medios');
  r := app.egresos_de_hoy();
  assert pg_temp.ids(r) = array[pg_temp.k('vecina')], 'solo la suya: ' || r::text;
  assert r -> 'egresos' -> 0 -> 'registrado_por' ->> 'id' = '00000000-0000-0000-0000-0000000221c2';
  assert pg_temp.error_de(format($q$select app.fn_deshacer_egreso(%L)$q$, pg_temp.k('tarde'))) like 'P0002:%';
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
do $$
begin
  assert not (pg_temp.k('vecina') = any (pg_temp.ids(app.egresos_de_hoy()))), 'A no ve la de B';
end $$;

-- ── 3. Un egreso de ayer registrado ayer no es de hoy ───────────────────────────
reset role;
do $$
declare e uuid;
begin
  e := pg_temp.k('vecina');
  alter table public.estancias disable trigger estancia_egreso_sello;
  update public.estancias
     set egreso_en = now() - interval '14 hours', egreso_capturado_en = now() - interval '13 hours'
   where id = pg_temp.k('tarde');
  alter table public.estancias enable trigger estancia_egreso_sello;
end $$;
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
do $$
begin
  assert not (pg_temp.k('tarde') = any (pg_temp.ids(app.egresos_de_hoy()))), 'ayer y registrado ayer';
  assert jsonb_array_length(app.egresos_de_hoy() -> 'egresos') = 3;
end $$;

-- ── 3b. De madrugada: lo de anoche sigue, porque el corte aún no pasa (1376) ─────────────
-- En C ahora son las 02:00: lo de hace 5 h (21:00 de ayer) es de esta guardia, sin marca de «salió antes»; lo de hace
-- 20 h (06:00 de ayer), de la anterior.
select pg_temp.como('00000000-0000-0000-0000-0000000221d4');
select pg_temp.entrar_al_piso('00000000-0000-0000-0000-0000000221c3');
do $$
begin
  perform pg_temp.guardar('anoche', pg_temp.ingresar('Anoche', '2210000010', interval '3 days'));
  perform pg_temp.guardar('antes', pg_temp.ingresar('Antes', '2210000011', interval '3 days'));
  perform app.fn_egresar_censo(pg_temp.k('anoche'), 'alta', 'propios_medios');
  perform app.fn_egresar_censo(pg_temp.k('antes'), 'alta', 'propios_medios');
end $$;
reset role;
do $$
declare
  r jsonb;
  a uuid := pg_temp.k('anoche');
  b uuid := pg_temp.k('antes');
begin
  alter table public.estancias disable trigger estancia_egreso_sello;
  update public.estancias set egreso_en = now() - interval '5 hours', egreso_capturado_en = now() - interval '5 hours' where id = a;
  update public.estancias set egreso_en = now() - interval '20 hours', egreso_capturado_en = now() - interval '20 hours' where id = b;
  alter table public.estancias enable trigger estancia_egreso_sello;
  set local role authenticated;
  r := app.egresos_de_hoy();
  assert r ->> 'zona' = pg_temp.zona_madrugada(), r ->> 'zona';
  assert (r ->> 'dia')::date = (now() at time zone (r ->> 'zona'))::date - 1, r ->> 'dia';
  assert exists (select from jsonb_array_elements(r -> 'egresos') x where x ->> 'estancia_id' = a::text and not (x ->> 'salio_antes')::boolean
                    and x ->> 'deshacer' is not null), 'lo de anoche, y se puede deshacer: ' || r::text;
  assert not (b = any (pg_temp.ids(r))), 'lo de antes del corte, no';
end $$;

-- ── 4. Como dueño: el disparador manda; una persona de otro servicio no se anota ─
reset role;
do $$
declare e public.estancias;
begin
  update public.estancias set egreso_registrado_por = '00000000-0000-0000-0000-0000000221c0'
   where id = pg_temp.k('tarde');
  e := (select x from public.estancias x where x.id = pg_temp.k('tarde'));
  assert e.egreso_registrado_por = '00000000-0000-0000-0000-0000000221c1', 'no se edita: ' || e::text;
end $$;

-- ── 5. La zona con la que se calculó el periodo viaja en la respuesta (0280) ────
-- La interfaz pinta «salió ayer/hoy HH:MM» con ella (antes, con Mérida fija). Cada unidad, la suya:
-- B está en America/Tijuana y A en su zona de mediodía.
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000221d1');
do $$
declare r jsonb; g jsonb;
begin
  r := app.egresos_de_hoy();
  g := app.egresos_de_la_guardia();
  assert r ->> 'zona' = pg_temp.zona_mediodia(), 'A: ' || (r ->> 'zona');
  assert g ->> 'zona' = pg_temp.zona_mediodia(), 'A guardia: ' || (g ->> 'zona');
  assert (r ->> 'dia')::date = (now() at time zone (r ->> 'zona'))::date;
  -- El egreso de hace 13 h es de un día anterior EN ESA ZONA (lo que la interfaz dirá «ayer»).
  assert exists (select from jsonb_array_elements(r -> 'egresos') x
                  where (x ->> 'salio_antes')::boolean
                    and ((x ->> 'egreso_en')::timestamptz at time zone (r ->> 'zona'))::date = (r ->> 'dia')::date - 1);
end $$;
select pg_temp.como('00000000-0000-0000-0000-0000000221d2');
do $$
declare r jsonb; g jsonb;
begin
  r := app.egresos_de_hoy();
  g := app.egresos_de_la_guardia();
  assert r ->> 'zona' = 'America/Tijuana' and g ->> 'zona' = 'America/Tijuana', r::text || g::text;
  assert (r ->> 'dia')::date = ((now() at time zone 'America/Tijuana') - interval '7 hours')::date;
  assert ((r ->> 'desde')::timestamptz at time zone 'America/Tijuana')::time = time '07:00';
  assert (r ->> 'desde')::timestamptz <= now() and (r ->> 'hasta')::timestamptz > now();
  assert ((g ->> 'desde')::timestamptz at time zone 'America/Tijuana')::time = time '07:00';
  assert not (pg_temp.k('tarde') = any (pg_temp.ids(r))), 'B no ve a A';
end $$;
-- Sin sesión: nada (la zona no se filtra a quien no tiene servicio).
select pg_temp.como(null);
do $$
begin
  assert pg_temp.error_de('select app.egresos_de_la_guardia()') like '42501:%';
end $$;

rollback;
