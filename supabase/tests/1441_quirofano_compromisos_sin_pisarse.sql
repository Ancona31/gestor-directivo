-- 1441 · Compromisos de la junta sin pisarse, con dos hospitales (lib/quirofano_dos_personas.sql). El mismo dato choca y
-- dice qué hay y quién; «poner lo mío» entra; repetir la clave no guarda otra vez, y si otra persona ya lo cambió, choca; apagado o sin lo visto, como antes; la
-- vecina no lo encuentra y el aviso no le dice nada; quien modera sin ser jefe, la misma regla.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_repetir.sql

-- Una junta cerrada, la siguiente abierta, y compromisos «General» en la cerrada (c: el que se revisa; otros, abiertos).
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en, cerrada_en, cerrada_por)
  select pg_temp.k('ciclo-' || n || h), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '9 hours', now() - interval '8 hours', now() + interval '1 hour',
         case n when 1 then now() - interval '5 hours' end, case n when 1 then pg_temp.k('p-' || q) end
    from (values ('a', 'ana'), ('b', 'carla')) x (h, q), generate_series(1, 2) n,
         lateral (select app.lunes_de(current_date) + 21 + 7 * n) y (l);
update public.servicios_hospital set responde_compromisos = true
 where unidad_id in (pg_temp.k('ua'), pg_temp.k('ub')) and quitado_en is null and servicio_argus_id is null;
insert into public.colegiada_compromisos (id, unidad_id, servicio_id, ciclo_id, responsable_servicio_hospital_id, texto, para_fecha, general, anotado_por)
  select pg_temp.k('k' || n || h), pg_temp.k('u' || h), pg_temp.k('s' || h), pg_temp.k('ciclo-1' || h),
         (select id from public.servicios_hospital s where s.unidad_id = pg_temp.k('u' || h) and s.responde_compromisos order by s.nombre collate "C" limit 1),
         'Sangre disponible', current_date + 1, true, pg_temp.k('p-' || q)
    from (values ('a', 'ana'), ('b', 'carla')) x (h, q), generate_series(1, 4) n;
create function pg_temp.kk(n text) returns text language sql security definer as $$
  select concat_ws('|', k.texto, k.para_fecha - current_date, k.estado, p.nombre_completo, case when k.anulado_en is not null then 'quitado' end)
    from public.colegiada_compromisos k left join public.personal p on p.id = k.revisado_por where k.id = pg_temp.k(n) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
-- 0. Repetir, cuando se perdió la respuesta.
do $$
declare
  rev constant text := format('select app.fn_revisar_compromiso(%L, %%L, %%s, %%L, %%s)', pg_temp.k('k1a'));
  gua constant text := format('select app.%%s(%L, %%L, %%s, %%s, %%L)', pg_temp.k('k2a'));
  fn text;
  v text;
begin
  foreach v in array array['null', '{V}'] loop
    perform pg_temp.repite('revisar ' || v, 'ana', 'beto', format(rev, 'cumplido', v, '{"estado": "pendiente"}', '{K}'),
      format(gua, 'fn_guardar_compromiso', '{"texto": "Otro"}', 'null', 'null', null),
      format(rev, 'no_cumplido', 'null', '{"estado": "cumplido"}', 'null'),
      format(rev, 'cumplido', 'null', '{"estado": "no_cumplido"}', 'null'), 'estado|no_cumplido|Beto');
    foreach fn in array array['fn_guardar_compromiso', 'fn_mesa_guardar_compromiso'] loop
      perform pg_temp.repite(fn || v, 'ana', 'beto', format(gua, fn, '{"texto": "De Ana"}', v, '{K}', '{"texto": "Sangre disponible"}'),
        format(gua, fn, jsonb_build_object('para_fecha', current_date + 2), 'null', 'null', jsonb_build_object('para_fecha', current_date + 1)),
        format(gua, fn, '{"texto": "De Beto"}', 'null', 'null', '{"texto": "De Ana"}'),
        format(gua, fn, '{"texto": "De Ana"}', 'null', 'null', '{"texto": "De Beto"}'), 'texto|De Beto|Beto');
    end loop;
  end loop;
end $$;

-- 1. Cumplido o no.
do $$
declare
  q constant text := format('select app.fn_revisar_compromiso(%L, %%L, %%L, %%L, %%L)', pg_temp.k('k1a'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, 'cumplido', null, '{"estado": "pendiente"}', pg_temp.k('r1')) into r;
  assert r ->> 'estado' = 'cumplido' and pg_temp.kk('k1a') = 'Sangre disponible|1|cumplido|Ana', pg_temp.kk('k1a');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, 'no_cumplido', null, '{"estado": "pendiente"}', null)) = 'estado|cumplido|Ana';
  -- Lo mismo: contesta «guardado» y sigue a nombre de Ana, aunque la versión ya no sea la que vio.
  assert pg_temp.choque(format(q, 'cumplido', 1, '{"estado": "pendiente"}', null)) = 'guardó';
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|cumplido|Ana', pg_temp.kk('k1a');
  -- «Poner lo mío», con lo que se enseñó; y la clave de Ana, repetida, no lo pisa.
  execute format(q, 'no_cumplido', null, '{"estado": "cumplido"}', null);
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|no_cumplido|Beto', pg_temp.kk('k1a');
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, 'cumplido', null, '{"estado": "pendiente"}', pg_temp.k('r1'))) = 'estado|no_cumplido|Beto', 'repetida';
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|no_cumplido|Beto', pg_temp.kk('k1a');
  -- Regresarlo a «por revisar» cuando ya cambió, también choca.
  assert pg_temp.choque(format(q, 'pendiente', null, '{"estado": "cumplido"}', null)) = 'estado|no_cumplido|Beto';
  assert pg_temp.falla(format(q, 'cumplido', null, '{"cama": 1}', null)) ->> 'pista' = 'visto';
  assert pg_temp.falla(format(q, 'cumplido', null, '{}', null)) ->> 'pista' = 'falta_visto';
  -- Sin lo visto, como antes: queda el último; y la versión vieja se rechaza.
  assert pg_temp.falla(format(q, 'cumplido', 1, null, null)) ->> 'pista' = 'conflicto_version';
  execute format(q, 'cumplido', null, null, null);
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|cumplido|Ana', pg_temp.kk('k1a');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, 'no_cumplido', null, '{"estado": "pendiente"}', null));
  assert pg_temp.no_la_ve(format(q, 'no_cumplido', null, null, null));
end $$;

-- 2. Corregir lo anotado: datos distintos no chocan; el mismo, sí.
do $$
declare
  q constant text := format('select app.fn_mesa_guardar_compromiso(%L, %%L, %%L, %%L, %%L)', pg_temp.k('k2a'));
  f constant text := format('select app.fn_guardar_compromiso(%L, %%L, null, null, %%L)', pg_temp.k('k2a'));
  r jsonb;
begin
  perform pg_temp.soy('ana');
  execute format(q, '{"texto": "Dos paquetes"}', 1, pg_temp.k('g1'), '{"texto": "Sangre disponible"}') into r;
  assert not (r ->> 'repetido')::boolean and pg_temp.kk('k2a') = 'Dos paquetes|1|pendiente', pg_temp.kk('k2a');
  perform pg_temp.soy('beto');
  execute format(q, jsonb_build_object('para_fecha', current_date + 2), 1, null, jsonb_build_object('para_fecha', current_date + 1));
  assert pg_temp.kk('k2a') = 'Dos paquetes|2|pendiente', pg_temp.kk('k2a');
  assert pg_temp.choque(format(q, '{"texto": "Tres paquetes"}', null, null, '{"texto": "Sangre disponible"}')) = 'texto|Dos paquetes|Ana';
  assert pg_temp.choque(format(q, '{"texto": "Dos paquetes"}', null, null, '{"texto": "Sangre disponible"}')) = 'guardó';
  assert pg_temp.choque(format(f, '{"texto": "Tres paquetes"}', '{"texto": "Sangre disponible"}')) = 'texto|Dos paquetes|Ana';
  execute format(q, '{"texto": "Tres paquetes"}', null, null, '{"texto": "Dos paquetes"}');
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format(q, '{"texto": "Dos paquetes"}', 1, pg_temp.k('g1'), '{"texto": "Sangre disponible"}')) = 'texto|Tres paquetes|Beto', 'repetida';
  assert pg_temp.kk('k2a') = 'Tres paquetes|2|pendiente', pg_temp.kk('k2a');
  -- Sin lo visto, como antes.
  assert pg_temp.falla(format(q, '{"texto": "De Ana"}', 1, null, null)) ->> 'pista' = 'conflicto_version';
  execute format(q, '{"texto": "De Ana"}', null, null, null);
  execute format(f, '{"texto": "Otra de Ana"}', null);
  assert pg_temp.kk('k2a') = 'Otra de Ana|2|pendiente', pg_temp.kk('k2a');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, '{"texto": "De Carla"}', null, null, '{"texto": "Sangre disponible"}'));
  assert pg_temp.no_la_ve(format(f, '{"texto": "De Carla"}', '{"texto": "Sangre disponible"}'));
end $$;

-- 3. Quitarlo: si alguien lo corrigió, no se quita sin verlo.
do $$
declare
  q constant text := format('select app.fn_anular_compromiso(%L, null, %%L, %%L)', pg_temp.k('k3a'));
  v jsonb;
begin
  perform pg_temp.soy('ana');
  select jsonb_build_object('compromiso', jsonb_build_object('texto', texto, 'para_fecha', para_fecha,
           'responsable_servicio_hospital_id', responsable_servicio_hospital_id, 'responsable_personal_id', null)) into v
    from public.colegiada_compromisos where id = pg_temp.k('k3a');
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k3a'), '{"texto": "Cuatro paquetes"}');
  perform pg_temp.soy('beto');
  assert pg_temp.choque(format(q, v, null)) like 'compromiso|%Cuatro paquetes%|Ana', pg_temp.choque(format(q, v, null));
  assert pg_temp.kk('k3a') = 'Cuatro paquetes|1|pendiente', pg_temp.kk('k3a');
  perform pg_temp.soy('carla');
  assert pg_temp.no_la_ve(format(q, v, null));
  perform pg_temp.soy('beto');
  execute format(q, jsonb_set(v, '{compromiso,texto}', '"Cuatro paquetes"'), pg_temp.k('q1'));
  assert pg_temp.kk('k3a') like '%|quitado', pg_temp.kk('k3a');
  execute format(q, jsonb_set(v, '{compromiso,texto}', '"Cuatro paquetes"'), pg_temp.k('q1'));
  assert pg_temp.falla(format(q, v, null)) ->> 'codigo' = 'P0002', 'ya no está';
end $$;

-- 4. En B, apagado: queda el último, aunque se mande lo visto. A sigue igual.
do $$
begin
  perform pg_temp.soy('carla');
  perform app.fn_revisar_compromiso(pg_temp.k('k1b'), 'cumplido', null, '{"estado": "pendiente"}');
  perform app.fn_revisar_compromiso(pg_temp.k('k1b'), 'no_cumplido', null, '{"estado": "pendiente"}');
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k2b'), '{"texto": "Uno"}', null, null, '{"texto": "Sangre disponible"}');
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k2b'), '{"texto": "Dos"}', null, null, '{"texto": "Sangre disponible"}');
  perform app.fn_anular_compromiso(pg_temp.k('k2b'), null, '{"compromiso": null}');
  assert pg_temp.kk('k1b') = 'Sangre disponible|1|no_cumplido|Carla' and pg_temp.kk('k2b') = 'Dos|1|pendiente|quitado', pg_temp.kk('k2b');
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|cumplido|Ana', pg_temp.kk('k1a');
end $$;
reset role;

-- 5. Dora modera con su cuenta, sin ser jefa ni suplente: apagado, como antes; encendido, la misma regla (1339).
\ir lib/quirofano_dora.sql
create function pg_temp.guarda_dora() returns void language plpgsql as $$
begin
  perform pg_temp.soy('dora');
  perform app.fn_revisar_compromiso(pg_temp.k('k1a'), 'no_cumplido', null, '{"estado": "pendiente"}', pg_temp.k('dora-r'));
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k4a'), '{"texto": "De Dora"}', null, pg_temp.k('dora-g'), '{"texto": "otro"}');
  assert pg_temp.kk('k1a') = 'Sangre disponible|1|no_cumplido|Dora' and pg_temp.kk('k4a') = 'De Dora|1|pendiente', pg_temp.kk('k4a');
end $$;
grant execute on all functions in schema pg_temp to public;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', false);
set local role authenticated;
select pg_temp.guarda_dora();
reset role;
select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', true);
set local role authenticated;
do $$
begin
  perform pg_temp.soy('ana');
  assert pg_temp.choque(format('select app.fn_revisar_compromiso(%L, ''cumplido'', null, ''{"estado": "pendiente"}'')', pg_temp.k('k1a')))
         = 'estado|no_cumplido|Dora';
  perform pg_temp.soy('dora');
  assert pg_temp.choque(format('select app.fn_mesa_guardar_compromiso(%L, ''{"texto": "Otra"}'', null, null, ''{"texto": "Sangre disponible"}'')', pg_temp.k('k4a')))
         = 'texto|De Dora|Dora';
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k4a'), '{"texto": "Dos"}', null, pg_temp.k('dora-g2'), '{"texto": "De Dora"}');
  perform app.fn_mesa_guardar_compromiso(pg_temp.k('k4a'), '{"texto": "Dos"}', null, pg_temp.k('dora-g2'), '{"texto": "De Dora"}');
  assert pg_temp.kk('k4a') = 'Dos|1|pendiente', pg_temp.kk('k4a');
end $$;
reset role;

rollback;
