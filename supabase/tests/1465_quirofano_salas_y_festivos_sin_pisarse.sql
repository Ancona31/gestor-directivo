-- 1465 · Días, servicios, cierres, ofrecer y quitar una sala, y festivos, sin pisarse y con su «Deshacer», con dos
-- hospitales (lib/quirofano_dos_personas.sql). La vecina no encuentra nada de A y, apagado, queda el último, como antes.
begin;
\ir lib/quirofano_dos_personas.sql

-- Los turnos abiertos de una sala, como los ve la pantalla, menos los que se pidan: «6:vespertino».
create function pg_temp.celdas(n text) returns jsonb language sql stable security definer as $$
  select jsonb_agg(jsonb_build_object('dia', d, 'turno', t, 'servicio', x.servicio_hospital_id, 'abierto',
           app.mesa_casilla_abierta(s, d, t, x.asignacion)) order by d, t)
    from public.salas s cross join generate_series(1, 7) d cross join unnest(enum_range(null::public.turno_quirurgico)) t
    left join public.sala_semana_tipo x on x.sala_id = s.id and x.dia_semana = d and x.turno = t where s.id = pg_temp.t(n) $$;
create function pg_temp.abiertos(n text, variadic menos text[]) returns jsonb language sql as $$
  select jsonb_agg(x - 'abierto') from jsonb_array_elements(pg_temp.celdas(n)) x
   where (x ->> 'abierto')::boolean and not (x ->> 'dia') || ':' || (x ->> 'turno') = any (menos) $$;
create function pg_temp.menos(l jsonb, d integer, t text) returns jsonb language sql as
  $$ select jsonb_agg(x) from jsonb_array_elements(l) x where not (x ->> 'dia' = d::text and x ->> 'turno' = t) $$;
create function pg_temp.cierra(n text, visto jsonb, nuevos jsonb, clave uuid default null) returns text language sql as $$
  select format('select app.fn_mesa_guardar_dias_sala(%L, %L, 1, %L, %L)', pg_temp.t(n), nuevos, jsonb_build_object('abiertos', visto), clave) $$;
create function pg_temp.cerradas(n text) returns text language sql as $$
  select string_agg((x ->> 'dia') || ':' || left(x ->> 'turno', 1), ',') from jsonb_array_elements(pg_temp.celdas(n)) x
   where not (x ->> 'abierto')::boolean and x ->> 'turno' <> 'nocturno' $$;
create function pg_temp.sh(u text, a text) returns uuid language sql security definer as $$
  select id from public.servicios_hospital where unidad_id = pg_temp.k(u) and upper(abreviatura) = upper(a) and quitado_en is null $$;
-- «CG URO», o «todos».
create function pg_temp.lista(u text, l text) returns jsonb language sql as $$
  select jsonb_build_object('todos', l = 'todos', 'servicios', coalesce((select jsonb_agg(pg_temp.sh(u, a) order by pg_temp.sh(u, a)::text)
    from unnest(string_to_array(nullif(l, 'todos'), ' ')) a), '[]')) $$;
create function pg_temp.usan(n text, u text, visto text, nuevo text, clave uuid default null, devolver jsonb default null) returns text language sql as $$
  select format('select app.fn_mesa_guardar_permitidos(%L, %L, %L, 1, %L, %L, %L)', pg_temp.t(n), nuevo = 'todos',
                pg_temp.lista(u, nuevo) -> 'servicios', pg_temp.lista(u, visto), clave, devolver) $$;
create function pg_temp.permitidos(n text) returns text language sql security definer as $$
  select case when s.admite = 'todos' then 'todos' else (select string_agg(h.abreviatura, ' ' order by h.abreviatura)
      from public.sala_servicios_permitidos p join public.servicios_hospital h on h.id = p.servicio_hospital_id
     where p.sala_id = s.id and p.anulado_en is null) end from public.salas s where s.id = pg_temp.t(n) $$;
create function pg_temp.casilla(n text, d integer, t text) returns text language sql security definer as $$
  select coalesce(h.abreviatura, x.asignacion::text) from public.sala_semana_tipo x left join public.servicios_hospital h on h.id = x.servicio_hospital_id
   where x.sala_id = pg_temp.t(n) and x.dia_semana = d and x.turno::text = t $$;
create function pg_temp.reparte(n text, d integer, t text, s uuid) returns void language sql security definer as $$
  update public.sala_semana_tipo set asignacion = 'servicio', servicio_hospital_id = s where sala_id = pg_temp.t(n) and dia_semana = d and turno::text = t $$;
create function pg_temp.cierre(n text) returns text language sql security definer as $$
  select string_agg(coalesce(motivo, '-'), ',') from public.sala_excepciones where sala_id = pg_temp.t(n) and anulada_en is null and asignacion = 'cerrada' $$;
create function pg_temp.sala(n text) returns text language sql security definer as
  $$ select concat_ws('|', quitada_en is not null, ofrece_libres) from public.salas where id = pg_temp.t(n) $$;
create function pg_temp.otra_vez_quitada(n text) returns void language sql security definer as
  $$ update public.salas set quitada_en = now() + interval '1 minute' where id = pg_temp.t(n) $$;
create function pg_temp.festivo(u text, d date) returns text language sql security definer as
  $$ select cambio || '|' || nombre from public.festivos where unidad_id = pg_temp.k(u) and fecha = d and anulado_en is null $$;
create function pg_temp.id_festivo(u text, d date) returns uuid language sql security definer as
  $$ select id from public.festivos where unidad_id = pg_temp.k(u) and fecha = d and anulado_en is null $$;
create function pg_temp.fabrica(u text) returns date language sql stable security definer as $$
  select f.fecha from app.festivos_de_fabrica(extract(year from current_date)::integer + 1) f order by f.fecha limit 1 $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 1. Días y turnos: dos personas cierran turnos distintos; «Deshacer» regresa solo el suyo, con su servicio.
do $$
declare
  abrio jsonb;
  r jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.reparte('sala-a', 6, 'vespertino', pg_temp.sh('ua', 'CG'));
  abrio := pg_temp.abiertos('sala-a', '');
  execute pg_temp.cierra('sala-a', abrio, pg_temp.abiertos('sala-a', '6:vespertino'), pg_temp.k('d1')) into r;
  assert r -> 'cerradas' = jsonb_build_array(jsonb_build_object('dia', 6, 'turno', 'vespertino', 'servicio', pg_temp.sh('ua', 'CG'))), r::text;
  -- Beto no lo vio y cierra otro: ya no se le rechaza y no reabre el de Ana.
  perform pg_temp.soy('beto');
  execute pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 7, 'vespertino')) into r;
  assert pg_temp.cerradas('sala-a') = '6:v,7:v' and jsonb_array_length(r -> 'cerradas') = 1, pg_temp.cerradas('sala-a');
  -- El mismo que ya cerró Ana: no cambia nada, no hay qué deshacer.
  execute pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 6, 'vespertino')) into r;
  assert not (r ->> 'cambio')::boolean and r -> 'cerradas' = '[]', r::text;
  -- Ana deshace: vuelve el suyo, de su servicio; el de Beto sigue cerrado.
  perform pg_temp.soy('ana');
  execute pg_temp.cierra('sala-a', pg_temp.menos(abrio, 6, 'vespertino'), abrio);
  assert pg_temp.cerradas('sala-a') = '7:v' and pg_temp.casilla('sala-a', 6, 'vespertino') = 'CG', pg_temp.casilla('sala-a', 6, 'vespertino');
  -- Su primera clave, repetida, le dice que ya está abierto y no lo cierra otra vez (1478).
  assert pg_temp.choque(pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 6, 'vespertino'), pg_temp.k('d1'))) like 'abiertos|%|Ana' and pg_temp.cerradas('sala-a') = '7:v';
  -- Sin lo visto, la versión se revisa y queda la lista completa, como antes.
  assert pg_temp.falla(format('select app.fn_mesa_guardar_dias_sala(%L, %L, 1)', pg_temp.t('sala-a'), abrio)) ->> 'pista' = 'conflicto_version';
  perform app.fn_mesa_guardar_dias_sala(pg_temp.t('sala-a'), abrio);
  assert pg_temp.cerradas('sala-a') is null;
end $$;

-- 2. Servicios que pueden usarla.
do $$
declare
  r jsonb;
  d jsonb;
begin
  perform pg_temp.soy('ana');
  perform pg_temp.reparte('sala-a', 1, 'matutino', pg_temp.sh('ua', 'CG'));
  perform pg_temp.reparte('sala-a', 2, 'matutino', pg_temp.sh('ua', 'CG'));
  execute pg_temp.usan('sala-a', 'ua', 'todos', 'CG URO', pg_temp.k('p1'));
  -- Beto veía «Todos» y deja una lista distinta: se le dice. La misma: no cambia nada.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'todos', 'URO')) #>> '{detalle,datos,0,por,nombre}' = 'Ana';
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'todos', 'URO')) #> '{detalle,datos,0,ahora}' = pg_temp.lista('ua', 'CG URO');
  execute pg_temp.usan('sala-a', 'ua', 'todos', 'URO CG') into r;
  assert not (r ->> 'cambio')::boolean and not r ? 'soltados', r::text;
  -- Beto agrega Ginecología; Ana, sin verla, quita Cirugía: se queda lo de los dos.
  execute pg_temp.usan('sala-a', 'ua', 'CG URO', 'CG URO GYO');
  perform pg_temp.soy('ana');
  execute pg_temp.usan('sala-a', 'ua', 'CG URO', 'URO') into d;
  assert pg_temp.permitidos('sala-a') = 'GyO URO', pg_temp.permitidos('sala-a');
  assert d -> 'antes' = pg_temp.lista('ua', 'CG URO GYO') and d -> 'despues' = pg_temp.lista('ua', 'GYO URO'), d::text;
  assert jsonb_array_length(d #> '{soltados,casillas}') = 3 and pg_temp.casilla('sala-a', 1, 'matutino') = 'colegiada', d::text;
  -- Mientras, Beto cierra uno de los turnos que se soltaron. Ana deshace, en un solo paso: vuelve Cirugía con el turno que
  -- sigue abierto; el que cerró Beto sigue cerrado y Ginecología se queda.
  perform pg_temp.soy('beto');
  execute pg_temp.cierra('sala-a', pg_temp.abiertos('sala-a', ''), pg_temp.abiertos('sala-a', '2:matutino'));
  perform pg_temp.soy('ana');
  execute pg_temp.usan('sala-a', 'ua', 'GYO URO', 'CG GYO URO', null, d -> 'soltados');
  assert pg_temp.permitidos('sala-a') = 'CG GyO URO', pg_temp.permitidos('sala-a');
  assert pg_temp.casilla('sala-a', 1, 'matutino') = 'CG' and pg_temp.casilla('sala-a', 2, 'matutino') = 'sin_turno';
  -- Deshacer el «Todos» de Ana cuando otros ya cambiaron la lista: no se pisa.
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'CG URO', 'todos')) ->> 'pista' = 'dato_cambio';
  -- Entre los dos quitarían todos: tampoco.
  execute pg_temp.usan('sala-a', 'ua', 'CG GYO URO', 'CG');
  perform pg_temp.soy('beto');
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'CG GYO URO', 'GYO URO')) #> '{detalle,datos,0,ahora}' = pg_temp.lista('ua', 'CG');
  execute pg_temp.usan('sala-a', 'ua', 'CG', 'todos');
  perform pg_temp.soy('ana');
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'CG', 'CG URO')) #>> '{detalle,datos,0,por,nombre}' = 'Beto';
  assert pg_temp.choque(pg_temp.usan('sala-a', 'ua', 'todos', 'CG URO', pg_temp.k('p1'))) = 'servicios|{"todos": true, "servicios": []}|Beto'
     and pg_temp.permitidos('sala-a') = 'todos', 'la clave de Ana, repetida, no guarda otra vez';
  assert pg_temp.falla(format('select app.fn_mesa_guardar_permitidos(%L, true, null, 1)', pg_temp.t('sala-a'))) ->> 'pista' = 'conflicto_version';
end $$;

-- 3. Cerrar por fecha, quitar el cierre y ofrecer.
do $$
declare
  f constant date := pg_temp.dia('ua') + 21;
  c constant text := format('select app.fn_ms_cerrar_fecha(%L, %L, null, %%L, %%L)', pg_temp.t('propia-a'), f);
  q text := 'select app.fn_ms_quitar_cierre(%L, 1, %L)';
  o constant text := format('select app.fn_ms_ofrecer(%L, true, 1, ''{"ofrece": false}'')', pg_temp.t('propia-a'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(c, 'Fumigación', '{"cierre": null}') into r;
  q := format(q, r ->> 'excepcion_id', '%s');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(c, 'Falla del aire', '{"cierre": null}')) = 'cierre|{"motivo": "Fumigación"}|Ana';
  assert pg_temp.falla(format(c, '', '{"cierre": null}')) is null and pg_temp.cierre('propia-a') = 'Fumigación', 'sin motivo, se queda el suyo';
  execute format(c, 'Falla del aire', '{"cierre": {"motivo": "Fumigación"}}');
  assert pg_temp.cierre('propia-a') = 'Falla del aire', pg_temp.cierre('propia-a');
  -- Ana lo quita sin haber visto el motivo nuevo: se le dice. Al quitarlo, se contesta con qué motivo estaba.
  perform pg_temp.soy('ana');
  assert pg_temp.choque(replace(q, '%s', '{"cierre": {"motivo": "Fumigación"}}')) = 'cierre|{"motivo": "Falla del aire"}|Beto';
  execute replace(q, '%s', '{"cierre": {"motivo": "Falla del aire"}}') into r;
  assert (r ->> 'cambio')::boolean and r ->> 'motivo' = 'Falla del aire' and pg_temp.cierre('propia-a') is null, r::text;
  -- Beto también lo quita: no cambia nada. Y si él la cerró otra vez, «Deshacer» de Ana no pisa su motivo.
  perform pg_temp.soy('beto');
  execute replace(q, '%s', '{"cierre": {"motivo": "Falla del aire"}}') into r;
  assert not (r ->> 'cambio')::boolean, r::text;
  execute format(c, 'Junta', '{"cierre": null}');
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(c, 'Falla del aire', '{"cierre": null}')) = 'cierre|{"motivo": "Junta"}|Beto';
  -- Sin lo visto: el primero se queda, sin aviso, como antes.
  assert (app.fn_ms_cerrar_fecha(pg_temp.t('propia-a'), f, null, 'Otra') ->> 'repetido')::boolean and pg_temp.cierre('propia-a') = 'Junta';

  execute o;
  perform pg_temp.soy('beto');
  assert pg_temp.falla(o) is null and pg_temp.sala('propia-a') = 'f|t', 'los dos encienden lo mismo';
end $$;

-- 4. Quitar la sala y restaurarla.
do $$
declare
  q constant text := format('select app.fn_ms_restaurar_sala(%L, %%L)', pg_temp.t('sala-a'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  r := app.fn_quitar_sala(pg_temp.t('sala-a'), pg_temp.k('q1'));
  assert app.fn_quitar_sala(pg_temp.t('sala-a'), pg_temp.k('q1')) = r, 'repetida, contesta lo mismo';
  perform pg_temp.soy('beto');
  assert pg_temp.no_la_ve(format('select app.fn_quitar_sala(%L)', pg_temp.t('sala-a'))), 'al segundo no se le ofrece deshacer';
  perform app.fn_ms_restaurar_sala(pg_temp.t('sala-a'));
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format(q, r)) is null and pg_temp.sala('sala-a') = 'f|f', 'ya la había restaurado Beto';
  -- Beto la quitó otra vez: «Deshacer» de Ana no la regresa.
  perform pg_temp.otra_vez_quitada('sala-a');
  assert pg_temp.falla(format(q, r)) ->> 'pista' = 'dato_cambio' and pg_temp.sala('sala-a') = 't|f';
  perform app.fn_ms_restaurar_sala(pg_temp.t('sala-a'));
end $$;

-- 5. Festivos: por día.
do $$
declare
  d constant date := pg_temp.dia('ua');
  x constant date := pg_temp.fabrica('ua');
  g constant text := 'select app.fn_guardar_festivo(%L, %L, %L, null, %L, %L)';
  a text;
begin
  perform pg_temp.soy('ana');
  execute format(g, d, 'Fumigación', 'agregado', '{"festivo": null}', pg_temp.k('f1'));
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(g, d, 'Aniversario', 'agregado', '{"festivo": null}', null))
         = 'festivo|{"cambio": "agregado", "nombre": "Fumigación"}|Ana';
  assert pg_temp.falla(format(g, d, 'Fumigación', 'agregado', '{"festivo": null}', null)) is null;
  execute format(g, d + 1, 'Aniversario', 'agregado', '{"festivo": null}', null);
  a := format('select app.fn_anular_festivo(%L, 1, ''{"festivo": {"cambio": "agregado", "nombre": "Fumigación"}}'')', pg_temp.id_festivo('ua', d));
  execute format(g, d, 'Aniversario', 'agregado', '{"festivo": {"cambio": "agregado", "nombre": "Fumigación"}}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(g, d, 'Fumigación', 'agregado', '{"festivo": null}', pg_temp.k('f1'))) = 'festivo|{"cambio": "agregado", "nombre": "Aniversario"}|Beto';
  assert pg_temp.festivo('ua', d) = 'agregado|Aniversario' and pg_temp.festivo('ua', d + 1) = 'agregado|Aniversario';
  assert pg_temp.choque(a) = 'festivo|{"cambio": "agregado", "nombre": "Aniversario"}|Beto';
  execute replace(a, 'Fumigación', 'Aniversario');
  -- Quitarlo dos veces es lo mismo; y a quien lo iba a cambiar se le dice que ya no está.
  perform pg_temp.soy('beto');
  assert pg_temp.falla(a) is null and pg_temp.festivo('ua', d) is null;
  assert pg_temp.choque(format(g, d, 'Otro', 'agregado', '{"festivo": {"cambio": "agregado", "nombre": "Aniversario"}}', null)) = 'festivo|-|Ana';
  -- Uno de fábrica: los dos lo apagan.
  execute format(g, x, '', 'quitado', '{"festivo": null}', null);
  perform pg_temp.soy('ana');
  assert pg_temp.falla(format(g, x, '', 'quitado', '{"festivo": null}', null)) is null and pg_temp.festivo('ua', x) like 'quitado|%';
  -- Sin lo visto, como antes.
  assert pg_temp.falla(format(g, d + 1, 'Otro', 'agregado', null, null)) ->> 'pista' = 'conflicto_version';
  perform pg_temp.guardar('festivo', pg_temp.id_festivo('ua', d + 1));
end $$;

-- 6. La vecina.
do $$
declare
  s constant text := quote_literal(pg_temp.t('sala-a'));
  antes text := concat_ws('·', pg_temp.cerradas('sala-a'), pg_temp.permitidos('sala-a'), pg_temp.sala('sala-a'), pg_temp.cierre('propia-a'),
                          pg_temp.festivo('ua', pg_temp.dia('ua') + 1));
  abrio jsonb;
  r jsonb;
  c uuid;
  d constant date := pg_temp.dia('ub');
begin
  c := (select id from public.sala_excepciones where sala_id = pg_temp.t('propia-a') and anulada_en is null);
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(pg_temp.cierra('sala-a', '[]', '[]'));
  assert pg_temp.no_la_ve(pg_temp.usan('sala-a', 'ub', 'todos', 'CG'));
  assert pg_temp.no_la_ve('select app.fn_quitar_sala(' || s || ')');
  assert pg_temp.no_la_ve('select app.fn_ms_restaurar_sala(' || s || ', ''{"quitada": null}'')');
  assert pg_temp.no_la_ve('select app.fn_ms_cerrar_fecha(' || s || ', current_date + 9, null, null, ''{"cierre": null}'')');
  assert pg_temp.no_la_ve(format('select app.fn_ms_quitar_cierre(%L, null, ''{"cierre": null}'')', c));
  assert pg_temp.no_la_ve('select app.fn_ms_ofrecer(' || s || ', true, null, ''{"ofrece": false}'')');
  assert pg_temp.no_la_ve(format('select app.fn_anular_festivo(%L, 1, ''{"festivo": null}'')', pg_temp.t('festivo')));
  -- En lo suyo, apagado: manda la lista completa y el último.
  abrio := pg_temp.abiertos('sala-b', '');
  perform app.fn_mesa_guardar_dias_sala(pg_temp.t('sala-b'), pg_temp.abiertos('sala-b', '6:vespertino'), null, jsonb_build_object('abiertos', abrio));
  perform app.fn_mesa_guardar_dias_sala(pg_temp.t('sala-b'), pg_temp.menos(abrio, 7, 'vespertino'), null, jsonb_build_object('abiertos', abrio));
  assert pg_temp.cerradas('sala-b') = '7:v', pg_temp.cerradas('sala-b');
  perform app.fn_mesa_guardar_permitidos(pg_temp.t('sala-b'), false, pg_temp.lista('ub', 'CG URO') -> 'servicios', null, pg_temp.lista('ub', 'todos'));
  perform app.fn_mesa_guardar_permitidos(pg_temp.t('sala-b'), true, null, null, pg_temp.lista('ub', 'CG'));
  assert pg_temp.permitidos('sala-b') = 'todos';
  perform app.fn_guardar_festivo(d, 'Uno', 'agregado', null, '{"festivo": null}');
  assert pg_temp.falla(format('select app.fn_guardar_festivo(%L, ''Dos'', ''agregado'', null, ''{"festivo": null}'')', d)) ->> 'pista' = 'conflicto_version';
  assert antes = concat_ws('·', pg_temp.cerradas('sala-a'), pg_temp.permitidos('sala-a'), pg_temp.sala('sala-a'), pg_temp.cierre('propia-a'),
                           pg_temp.festivo('ua', pg_temp.dia('ua') + 1));
end $$;
-- Dora modera A con su cuenta, sin ser jefa ni suplente. Apagado, lo suyo se guarda como antes; encendido, se le compara
-- igual que a la jefatura y se sabe que fue ella (1339). Lo de la jefatura se le niega con su motivo de siempre.
reset role;
insert into auth.users (id, is_anonymous) values (pg_temp.k('dora'), false);
insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), 'medico_base', 'Dora', pg_temp.k('dora'));
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  values (pg_temp.k('p-dora'), pg_temp.k('ua'), pg_temp.k('sa'), '814600009');
select pg_temp.soy('ana');
select app.fn_nombrar_moderador(pg_temp.k('p-dora'), pg_temp.k('sa'));
create function pg_temp.solo_jefatura(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege then
  return sqlerrm like 'Solo %';
end $$;
create function pg_temp.guarda_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  perform app.fn_mesa_guardar_dias_sala(pg_temp.t('sala-a'), pg_temp.menos(pg_temp.abiertos('sala-a', ''), 3, 'matutino'), null,
    '{"abiertos": []}', pg_temp.k('dora-d'));
  assert pg_temp.cerradas('sala-a') ~ '3:m', pg_temp.cerradas('sala-a');
  perform app.fn_mesa_guardar_permitidos(pg_temp.t('sala-a'), false, pg_temp.lista('ua', 'CG URO') -> 'servicios', null, pg_temp.lista('ua', 'todos'));
  assert pg_temp.permitidos('sala-a') = 'CG URO', pg_temp.permitidos('sala-a');
  perform app.fn_ms_ofrecer(pg_temp.t('propia-a'), false, null, '{"ofrece": false}');
  assert pg_temp.sala('propia-a') = 'f|f', pg_temp.sala('propia-a');
  perform app.fn_ms_quitar_cierre((app.fn_ms_cerrar_fecha(pg_temp.t('propia-a'), pg_temp.dia('ua') + 28, null, 'Suyo', '{"cierre": null}')
    ->> 'excepcion_id')::uuid, null, '{"cierre": null}');
  assert pg_temp.cierre('propia-a') = 'Junta', pg_temp.cierre('propia-a');
end $$;
create function pg_temp.no_puede_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  assert pg_temp.solo_jefatura(format('select app.fn_quitar_sala(%L, %L)', pg_temp.t('sala-a'), pg_temp.k('dora-x')));
  assert pg_temp.solo_jefatura(format('select app.fn_ms_restaurar_sala(%L, ''{"quitada": null}'', %L)', pg_temp.t('sala-a'), pg_temp.k('dora-y')));
  assert pg_temp.solo_jefatura(format('select app.fn_guardar_festivo(%L, ''De Dora'', ''agregado'', null, ''{"festivo": null}'', %L)',
    pg_temp.dia('ua') + 2, pg_temp.k('dora-f')));
  assert pg_temp.solo_jefatura(format('select app.fn_anular_festivo(%L, 1, ''{"festivo": null}'', %L)', pg_temp.t('festivo'), pg_temp.k('dora-a')));
end $$;
grant execute on function pg_temp.guarda_dora(), pg_temp.no_puede_dora(), pg_temp.solo_jefatura(text) to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora(), pg_temp.no_puede_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
declare
  abrio constant jsonb := pg_temp.abiertos('sala-a', '');
  c constant text := format('select app.fn_ms_cerrar_fecha(%L, %L, null, %%L, %%L)', pg_temp.t('propia-a'), pg_temp.dia('ua') + 28);
  r jsonb;
begin
  perform pg_temp.no_puede_dora();
  -- Turnos distintos: se quedan los dos cierres, aunque ella no vio el de Ana. Repetida, su clave
  -- choca con el que Ana volvió a abrir.
  perform pg_temp.soy('ana');
  execute pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 5, 'matutino'));
  perform pg_temp.soy('dora');
  execute pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 4, 'matutino'), pg_temp.k('dora-d2'));
  assert pg_temp.cerradas('sala-a') ~ '4:m.*5:m', pg_temp.cerradas('sala-a');
  perform pg_temp.soy('ana');
  execute pg_temp.cierra('sala-a', pg_temp.menos(abrio, 4, 'matutino'), abrio);
  perform pg_temp.soy('dora');
  assert pg_temp.choque(pg_temp.cierra('sala-a', abrio, pg_temp.menos(abrio, 4, 'matutino'), pg_temp.k('dora-d2'))) like 'abiertos|%|Ana';
  assert pg_temp.cerradas('sala-a') !~ '4:m', pg_temp.cerradas('sala-a');
  -- Los servicios de la sala y el motivo de un cierre chocan, y se dice quién.
  perform pg_temp.soy('ana');
  execute pg_temp.usan('sala-a', 'ua', 'CG URO', 'todos');
  execute format(c, 'Fumigación', '{"cierre": null}');
  perform pg_temp.soy('dora');
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'CG URO', 'URO')) #>> '{detalle,datos,0,por,nombre}' = 'Ana' and pg_temp.permitidos('sala-a') = 'todos';
  execute pg_temp.usan('sala-a', 'ua', 'todos', 'GYO');
  assert pg_temp.choque(format(c, 'Suyo', '{"cierre": null}')) = 'cierre|{"motivo": "Fumigación"}|Ana';
  execute format(c, 'Suyo', '{"cierre": {"motivo": "Fumigación"}}') into r;
  perform pg_temp.soy('ana');
  assert pg_temp.falla(pg_temp.usan('sala-a', 'ua', 'todos', 'CG')) #>> '{detalle,datos,0,por,nombre}' = 'Dora';
  assert pg_temp.choque(format('select app.fn_ms_quitar_cierre(%L, null, ''{"cierre": {"motivo": "Fumigación"}}'')', r ->> 'excepcion_id'))
         = 'cierre|{"motivo": "Suyo"}|Dora';
  -- Ofrecer es sí o no: queda como se quería. La sala de otro hospital no la encuentra.
  perform pg_temp.soy('dora');
  perform app.fn_ms_ofrecer(pg_temp.t('propia-a'), true, null, '{"ofrece": false}');
  assert pg_temp.sala('propia-a') = 'f|t', pg_temp.sala('propia-a');
  assert pg_temp.no_la_ve(pg_temp.usan('sala-b', 'ub', 'todos', 'CG')) and pg_temp.no_la_ve(pg_temp.cierra('sala-b', '[]', '[]'));
end $$;
reset role;

rollback;
