-- Pruebas de 0240, 0241 y 0245 (f1-cimientos-indicadores):
--  · app.dias_estancia cuenta días en la zona de la UNIDAD (hallazgo 9 de indicadores): igual que
--    antes para la unidad de fábrica y distinto en una unidad de otra zona;
--  · el umbral OFICIAL del indicador de espera en urgencias (12 h segundo nivel, 8 h tercero) no se
--    mueve con el aviso del jefe (hallazgo 2);
--  · día de guardia, inicio de la guardia y relevo en la zona de la unidad (hallazgo 11 del cierre de
--    Piso), con la misma salida que antes para la unidad de fábrica.
-- Dos unidades: A con la zona de fábrica, B en otra zona (America/Tijuana, UTC−8 en invierno).
-- Instantes fijos (las funciones son puras respecto del instante): no depende de la hora del día.
begin;
set constraints all immediate;
set constraints public.datos_propios deferred;

create or replace function pg_temp.como(usuario uuid) returns void
language sql as $$ select set_config('request.jwt.claim.sub', coalesce(usuario::text, ''), true) $$;
create or replace function pg_temp.fila(unidad uuid, ingreso timestamptz, egreso timestamptz)
returns public.estancias language plpgsql as $$
declare r public.estancias;
begin
  r.unidad_id := unidad; r.ingreso_en := ingreso; r.egreso_en := egreso;
  return r;
end $$;

insert into public.unidades (id, nombre) values ('00000000-0000-0000-0000-0000000240a1', 'Hospital de prueba A');
insert into public.unidades (id, nombre, zona_horaria) values
  ('00000000-0000-0000-0000-0000000240a2', 'Hospital de prueba B', 'America/Tijuana');
insert into public.servicios (id, unidad_id, nombre, clave) values
  ('00000000-0000-0000-0000-0000000240b1', '00000000-0000-0000-0000-0000000240a1', 'Ortopedia A', 'ortopedia'),
  ('00000000-0000-0000-0000-0000000240b2', '00000000-0000-0000-0000-0000000240a2', 'Ortopedia B', 'ortopedia');
insert into public.configuracion_servicio (servicio_id, unidad_id, camas_censables) values
  ('00000000-0000-0000-0000-0000000240b1', '00000000-0000-0000-0000-0000000240a1', 10),
  ('00000000-0000-0000-0000-0000000240b2', '00000000-0000-0000-0000-0000000240a2', 10);
insert into auth.users (id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000240f1', false),
  ('00000000-0000-0000-0000-0000000240f2', false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id) values
  ('00000000-0000-0000-0000-0000000240e1', '00000000-0000-0000-0000-0000000240a1',
   '00000000-0000-0000-0000-0000000240b1', 'jefe', 'Jefe Prueba A', '00000000-0000-0000-0000-0000000240f1'),
  ('00000000-0000-0000-0000-0000000240e2', '00000000-0000-0000-0000-0000000240a2',
   '00000000-0000-0000-0000-0000000240b2', 'jefe', 'Jefe Prueba B', '00000000-0000-0000-0000-0000000240f2');
grant execute on all functions in schema pg_temp to public;

-- ── 1. Días de estancia ────────────────────────────────────────────────────────
do $$
declare
  a constant uuid := '00000000-0000-0000-0000-0000000240a1';
  b constant uuid := '00000000-0000-0000-0000-0000000240a2';
  t timestamptz;
  i integer;
begin
  -- La zona de fábrica es la que la columna trae (sin literal en la prueba).
  assert (select zona_horaria from public.unidades where id = a) = app.zona_horaria_de_fabrica();
  -- Unidad de fábrica: idéntico a la fórmula vieja (fecha de Mérida), cada 37 minutos por 3 días,
  -- con egreso y sin él.
  for i in 0..120 loop
    t := '2026-12-30 18:00Z'::timestamptz + make_interval(mins => 37 * i);
    assert app.dias_estancia(pg_temp.fila(a, t, t + interval '29 hours'))
         = app.fecha_merida(t + interval '29 hours') - app.fecha_merida(t), t::text;
    assert app.dias_estancia(pg_temp.fila(a, t, t + interval '50 minutes'))
         = app.fecha_merida(t + interval '50 minutes') - app.fecha_merida(t), t::text;
  end loop;
  assert app.dias_estancia(pg_temp.fila(a, now() - interval '3 days', null))
       = app.fecha_merida(now()) - app.fecha_merida(now() - interval '3 days');
  -- Ingresó 23:30 de Mérida y egresó 01:30 (05:30Z → 07:30Z): en A cruza la medianoche (1 día); en
  -- B (21:30 → 23:30 de Tijuana) es el mismo día (0).
  assert app.dias_estancia(pg_temp.fila(a, '2026-11-29 05:30Z', '2026-11-29 07:30Z')) = 1;
  assert app.dias_estancia(pg_temp.fila(b, '2026-11-29 05:30Z', '2026-11-29 07:30Z')) = 0;
  -- Y al revés: 07:30Z → 08:30Z es 01:30 → 02:30 en A (0) y 23:30 → 00:30 en B (1).
  assert app.dias_estancia(pg_temp.fila(a, '2026-11-29 07:30Z', '2026-11-29 08:30Z')) = 0;
  assert app.dias_estancia(pg_temp.fila(b, '2026-11-29 07:30Z', '2026-11-29 08:30Z')) = 1;
  -- Fin de año: 31-dic 23:50 → 1-ene 00:10 locales.
  assert app.dias_estancia(pg_temp.fila(b, '2027-01-01 07:50Z', '2027-01-01 08:10Z')) = 1;
  assert app.fecha_local('2027-01-01 07:50Z', 'America/Tijuana') = '2026-12-31';
end $$;

-- ── 2. Umbral oficial (indicador) contra el del aviso (jefe) ───────────────────
set local role authenticated;
select pg_temp.como('00000000-0000-0000-0000-0000000240f1');
do $$
declare s constant uuid := '00000000-0000-0000-0000-0000000240b1';
begin
  -- Sin tipo: segundo nivel de fábrica → 12 h (el aviso sigue en 8 h, como hoy).
  assert app.umbral_indicador_espera_urgencias(s) = 12;
  assert app.umbral_espera_cama(s) = 8;
  -- El jefe ajusta el aviso a 6 h: el indicador no se mueve.
  perform app.fn_configurar_alerta_espera_cama(6);
  assert app.umbral_espera_cama(s) = 6 and app.umbral_indicador_espera_urgencias(s) = 12;
  -- Tercer nivel: 8 h; el aviso, a mano de nuevo en 24, no lo mueve.
  perform app.fn_elegir_tipo_hospital('umae_traumatologia');
  assert app.umbral_indicador_espera_urgencias(s) = 8;
  perform app.fn_configurar_alerta_espera_cama(24);
  assert app.umbral_espera_cama(s) = 24 and app.umbral_indicador_espera_urgencias(s) = 8;
  perform app.fn_elegir_tipo_hospital('hgz');
  assert app.umbral_indicador_espera_urgencias(s) = 12;
  -- La vecina no se ve.
  assert app.umbral_indicador_espera_urgencias('00000000-0000-0000-0000-0000000240b2') is null;
end $$;
reset role;
-- Sin tipo y con nivel 3 guardado en la unidad: 8 h por el nivel.
update public.unidades set nivel_atencion = 3 where id = '00000000-0000-0000-0000-0000000240a2';
do $$
begin
  assert app.umbral_indicador_espera_urgencias('00000000-0000-0000-0000-0000000240b2') = 8;
  assert app.umbral_espera_cama('00000000-0000-0000-0000-0000000240b2') = 8;
  assert app.umbral_indicador_espera_urgencias('00000000-0000-0000-0000-0000000240b1') = 12;
end $$;

-- ── 3. Guardias en la zona de la unidad ────────────────────────────────────────
-- Sin sesión (tareas, dueño): la zona de fábrica, idéntico al de antes.
select pg_temp.como(null);
do $$
declare t timestamptz; i integer;
begin
  for i in 0..80 loop
    t := '2026-12-31 05:00Z'::timestamptz + make_interval(mins => 23 * i);
    assert app.dia_de_guardia(t) = app.fecha_bitacora(t), t::text;
  end loop;
end $$;
set local role authenticated;
-- Jefe A (zona de fábrica): misma salida que la fórmula vieja.
select pg_temp.como('00000000-0000-0000-0000-0000000240f1');
do $$
declare g jsonb; t timestamptz; i integer;
begin
  for i in 0..80 loop
    t := '2026-12-31 05:00Z'::timestamptz + make_interval(mins => 23 * i);
    assert app.dia_de_guardia(t) = ((t at time zone app.zona_horaria_de_fabrica()) - interval '7 hours')::date, t::text;
  end loop;
  assert app.guardia_desde() = ((((now() at time zone app.zona_horaria_de_fabrica()) - interval '7 hours')::date
                                + time '07:00') at time zone app.zona_horaria_de_fabrica());
  -- 14:30Z = 08:30 de A: guardia del 30, de 07:00 a 07:00 locales; el relevo más cercano, el de las
  -- 07:00 del 30.
  g := app.guardia_en('2026-11-30 14:30Z');
  assert (g -> 'actual' ->> 'desde')::timestamptz = '2026-11-30 13:00Z', g::text;
  assert (g -> 'actual' ->> 'hasta')::timestamptz = '2026-12-01 13:00Z', g::text;
  assert (g -> 'relevo' ->> 'corte')::timestamptz = '2026-11-30 13:00Z', g::text;
end $$;
-- Jefe B (Tijuana): el mismo instante es 06:30 locales, todavía la guardia del 29.
select pg_temp.como('00000000-0000-0000-0000-0000000240f2');
do $$
declare g jsonb; z text := 'America/Tijuana';
begin
  assert app.zona_horaria_sesion() = z;
  assert app.dia_de_guardia('2026-11-30 14:30Z') = '2026-11-29';
  assert app.dia_de_guardia('2026-11-30 15:30Z') = '2026-11-30';
  -- Medianoche local y fin de mes: 30-nov 23:50 de Tijuana sigue en la guardia del 30.
  assert app.dia_de_guardia('2026-12-01 07:50Z') = '2026-11-30';
  assert app.guardia_desde() = (((now() at time zone z) - interval '7 hours')::date + time '07:00') at time zone z;
  g := app.guardia_en('2026-11-30 14:30Z');
  assert (g -> 'actual' ->> 'desde')::timestamptz = '2026-11-29 15:00Z', g::text;
  assert (g -> 'actual' ->> 'hasta')::timestamptz = '2026-11-30 15:00Z', g::text;
  assert (g -> 'relevo' ->> 'corte')::timestamptz = '2026-11-30 15:00Z', g::text;
  -- La unidad vecina (A) no es suya: días de estancia de una fila ajena, sin dato.
  assert app.dias_estancia(pg_temp.fila('00000000-0000-0000-0000-0000000240a1', now() - interval '1 day', null)) is null;
end $$;
reset role;
rollback;
