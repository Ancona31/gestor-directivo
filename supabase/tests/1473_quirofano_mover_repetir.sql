-- 1472 y 1473 · Repetir un guardado del lugar, el tiempo, el orden o un préstamo cuya respuesta se perdió, con dos hospitales
-- (lib/quirofano_mover.sql). Lo mismo para cada función con clave de «Mi servicio» y de la mesa:
--  1. Si nadie cambió nada, contesta lo mismo y no escribe.   2. Tampoco estorba que Beto cambie OTRO dato o la recorra.
--  3. Si Beto cambió ESE dato, choca y dice qué hay y que fue él; no escribe. 4. Si quedó en el mismo valor, no choca.
--  5. Apagado, igual: nunca un «listo» que no es cierto; se rechaza con el conflicto_version de siempre (adelantar, que
--     no trae versión, dice qué hay).   6. A Carla, la vecina, la misma clave no le enseña ni le cambia nada de A.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
insert into t select 'cx' || n, pg_temp.externa('a', n, '47.09', 'De prueba ' || n) from generate_series(1, 6) n;
insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ua'), pg_temp.k('sa'),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('ua') and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from (select app.lunes_de(pg_temp.dia('ua'))) y (l);
create function pg_temp.prog(c text) returns uuid language sql stable security definer as
  $$ select id from public.programaciones_quirofano where cirugia_id = pg_temp.t(c) and liberada_en is null $$;
create function pg_temp.prestado() returns uuid language sql stable security definer as
  $$ select id from public.mesa_prestamos where unidad_id = pg_temp.k('ua') and recuperado_en is null $$;
create function pg_temp.escrito() returns bigint language sql security definer as
  $$ select count(*) from auditoria.cambios where unidad_id = pg_temp.k('ua') $$;
create function pg_temp.interruptor(si boolean) returns void language sql security definer as
  $$ select app.proteger_guardados(pg_temp.k('sa'), 'quirofano', si) $$;
create function pg_temp.contesta(q text) returns jsonb language plpgsql as $$
declare r jsonb; begin execute q into r; return r - 'repetido'; end $$;
-- Lo que hace cada quien, en «Mi servicio» (ms) y en la mesa: lo de Beto, siempre con lo que hay en ese momento.
create function pg_temp.pon(m text, c text, d integer, tu text, e integer, clave text default null) returns text language sql stable as $$
  select case m when 'ms'
    then format('select app.fn_ms_programar(''cirugia'', %L, %L, %L, %L, %s::smallint, false, 60, p_clave => %s, p_visto => ''{"lugar": null}'')',
                pg_temp.t(c), pg_temp.t('propia-a'), pg_temp.dia('ua') + d, tu, e, coalesce(clave, 'null'))
    else format('select app.fn_mesa_apartar(''cirugia'', %L, %L, %L, %L, %s::smallint, false, 60, false, %s, ''{"lugar": null}'')',
                pg_temp.t(c), pg_temp.t('sala-a'), pg_temp.dia('ua') + d, tu, e, coalesce(clave, 'null')) end $$;
create function pg_temp.mueve(m text, c text, d integer, tu text, e integer) returns text language sql stable as $$
  select format('select app.fn_%s_mover({p:%s}, null, %L, %L, %L, %s::smallint, false, false, {v:%2$s}, {K})',
    m, c, pg_temp.t(case m when 'ms' then 'propia-a' else 'sala-a' end), pg_temp.dia('ua') + d, tu, e) $$;
create function pg_temp.quita(m text, c text) returns text language sql stable as $$
  select format('select app.fn_%s({p:%s}, null, {v:%2$s}, {K})', case m when 'ms' then 'ms_desprogramar' else 'mesa_liberar' end, c) $$;
create function pg_temp.tiempo(m text, c text, n integer, visto integer) returns text language sql stable as $$
  select format('select app.fn_%s_duracion({p:%s}, null, %s%s, %L, {K})', m, c, n, case m when 'mesa' then ', false' else '' end,
                jsonb_build_object('tiempo', visto)) $$;
create function pg_temp.ordena(visto text, nuevo text, toma text default null) returns text language sql stable as $$
  select format('select app.fn_ms_ordenar_turno(%L, %L, ''matutino'', jsonb_build_array(%s), null, jsonb_build_object(''orden'', jsonb_build_array(%s)), {K})',
    pg_temp.t('propia-a'), pg_temp.dia('ua'),
    (select string_agg(case when x = toma then format('jsonb_build_object(''id'', {p:%s}, ''arrastrada'', true)', x) else format('{p:%s}', x) end, ', ' order by n)
       from unnest(string_to_array(nuevo, ' ')) with ordinality z (x, n)),
    (select string_agg(format('{p:%s}', x), ', ' order by n) from unnest(string_to_array(visto, ' ')) with ordinality z (x, n))) $$;
-- Pone la clave y, fijos, los ids y lo que se ve ahora.
create function pg_temp.con(q text, clave text default 'null') returns text language plpgsql stable as $$
declare c text;
begin
  for c in select distinct m[1] from regexp_matches(q, '\{[pv]:(\w+)\}', 'g') m loop
    q := replace(replace(q, '{p:' || c || '}', coalesce(quote_literal(pg_temp.prog(c)), 'null') || '::uuid'),
                 '{v:' || c || '}', coalesce(quote_literal(pg_temp.v(pg_temp.prog(c))), 'null') || '::jsonb');
  end loop;
  return replace(replace(q, '{K}', clave), '{l}', coalesce(quote_literal(pg_temp.prestado()), 'null'));
end $$;
create function pg_temp.haz(quien text, q text) returns void language plpgsql as $$
declare u text;
begin
  perform pg_temp.soy(quien);
  foreach u in array string_to_array(q, ';') loop
    execute pg_temp.con(u);
  end loop;
end $$;
create temp table casos (n text primary key, antes text, guarda text, otro text, mismo text, regresa text, choque text, quien text default 'ana', apagado text);
do $$
declare
  ms constant text := 'ms';
  me constant text := 'mesa';
  mat constant text := 'matutino';
  ves constant text := 'vespertino';
  pre constant text := format('select app.fn_ms_prestar(%L, %L, ''vespertino'', false, {K}, 1, ''{"prestado": false}'')', pg_temp.t('propia-a'), pg_temp.dia('ua') + 3);
  rec constant text := 'select app.fn_ms_recuperar({l}, null, jsonb_build_object(''prestado'', {l}), {K})';
  ade constant text := format('select app.fn_mesa_adelantar(''cirugia'', %L, %%s, %%L, {K})', pg_temp.t('cx1'));
  tres constant text := pg_temp.pon(ms, 'cx1', 0, mat, 1) || ';' || pg_temp.pon(ms, 'cx2', 0, mat, 2) || ';' || pg_temp.pon(ms, 'cx3', 0, mat, 3);
  lote constant text := format('select app.fn_mesa_apartar_lote(%L, {K})', (select jsonb_agg(jsonb_build_object('ref_tipo', 'cirugia',
    'ref_id', pg_temp.t('cx' || i), 'sala_id', pg_temp.t('sala-a'), 'fecha', pg_temp.dia('ua'), 'turno', 'matutino', 'espacio', i,
    'duracion_min', 60, 'visto', '{"lugar": null}'::jsonb)) from generate_series(1, 2) i));
  m text;
  s text;
begin
  foreach m in array array[ms, me] loop
    s := pg_temp.pon(m, 'cx1', 0, mat, 1);
    insert into casos (n, antes, guarda, otro, mismo, regresa, choque) values
    (m || ' poner', null, replace(s, 'p_clave => null', 'p_clave => {K}'), pg_temp.tiempo(m, 'cx1', 75, 60),
      pg_temp.mueve(m, 'cx1', 1, mat, 1), pg_temp.mueve(m, 'cx1', 0, mat, 1), '+1 matutino 1|Beto'),
    (m || ' poner, y la quitan', null, replace(s, 'p_clave => null', 'p_clave => {K}'), pg_temp.pon(m, 'cx2', 0, mat, 2),
      pg_temp.quita(m, 'cx1'), s, 'cola|Beto'),
    (m || ' mover', s, pg_temp.mueve(m, 'cx1', 1, mat, 1), pg_temp.tiempo(m, 'cx1', 75, 60),
      pg_temp.mueve(m, 'cx1', 1, ves, 1), pg_temp.mueve(m, 'cx1', 1, mat, 1), '+1 vespertino 1|Beto'),
    (m || ' mover, y la quitan y la ponen', s, pg_temp.mueve(m, 'cx1', 1, mat, 1), pg_temp.pon(m, 'cx2', 0, mat, 1),
      pg_temp.quita(m, 'cx1') || ';' || pg_temp.pon(m, 'cx1', 1, ves, 1), pg_temp.mueve(m, 'cx1', 1, mat, 1), '+1 vespertino 1|Beto'),
    (m || ' quitar', s, pg_temp.quita(m, 'cx1'), pg_temp.pon(m, 'cx2', 0, mat, 1), pg_temp.pon(m, 'cx1', 1, mat, 1), pg_temp.quita(m, 'cx1'), '+1 matutino 1|Beto'),
    (m || ' tiempo', s, pg_temp.tiempo(m, 'cx1', 75, 60), pg_temp.mueve(m, 'cx1', 1, mat, 1), pg_temp.tiempo(m, 'cx1', 90, 75), pg_temp.tiempo(m, 'cx1', 75, 90), 'tiempo 90|Beto');
  end loop;
  -- Una pantalla abierta desde antes, que no manda lo visto: tampoco «listo», y sin tarjeta.
  insert into casos (n, antes, guarda, otro, mismo, regresa, choque)
    select replace(n, 'poner', 'poner sin lo visto'), antes, replace(guarda, '''{"lugar": null}''', 'null'), otro, mismo, regresa, 'PT409|conflicto_version'
      from casos where n like '%poner%';
  insert into casos (n, guarda, otro, mismo, regresa, choque) values
    ('ms prestar sin lo visto', replace(pre, '''{"prestado": false}''', 'null'), pg_temp.pon(ms, 'cx1', 0, mat, 1), rec, pre, 'PT409|conflicto_version');
  -- Apartar lleva la clave en su lugar.
  update casos set guarda = regexp_replace(guarda, 'false, null, (''\{"lugar"|null)', 'false, {K}, \1') where n like 'mesa poner%';
  insert into casos (n, antes, guarda, otro, mismo, regresa, choque, quien, apagado) values
  -- Que la recorran al acomodar el turno no es tocarla.
  ('ms mover, y la recorren', pg_temp.pon(ms, 'cx1', 1, mat, 1) || ';' || pg_temp.pon(ms, 'cx2', 0, mat, 1), pg_temp.mueve(ms, 'cx1', 0, mat, 2),
    pg_temp.ordena('cx2 cx1', 'cx1 cx2', 'cx2'), pg_temp.mueve(ms, 'cx1', 0, ves, 1), pg_temp.mueve(ms, 'cx1', 0, mat, 1), '+0 vespertino 1|Beto', 'ana', null),
  ('ms ordenar', tres, pg_temp.ordena('cx1 cx2 cx3', 'cx3 cx1 cx2', 'cx3'), pg_temp.mueve(ms, 'cx1', 2, mat, 1),
    pg_temp.ordena('cx3 cx2', 'cx2 cx3', 'cx2'), pg_temp.ordena('cx2 cx3', 'cx3 cx2', 'cx3'), 'orden %|Beto', 'ana', null),
  ('ms ordenar, y se la llevan', tres, pg_temp.ordena('cx1 cx2 cx3', 'cx3 cx1 cx2', 'cx3'), pg_temp.tiempo(ms, 'cx1', 45, 60),
    pg_temp.mueve(ms, 'cx3', 1, mat, 1), pg_temp.mueve(ms, 'cx3', 0, mat, 1), '+1 matutino 1|Beto', 'ana', null),
  ('ms prestar', null, pre, pg_temp.pon(ms, 'cx1', 0, mat, 1), rec, pre, 'prestado false|Beto', 'ana', null),
  ('ms recuperar', pre, rec, pg_temp.pon(ms, 'cx1', 0, mat, 1), pre, rec, 'prestado %|Beto', 'ana', null),
  ('mesa lote', null, lote, pg_temp.tiempo(me, 'cx1', 45, 60), pg_temp.mueve(me, 'cx2', 1, mat, 1), pg_temp.mueve(me, 'cx2', 0, mat, 2), '+1 matutino 1|Beto', 'ana', null),
  -- Subir es de cada servicio con los suyos: lo prueba Dani en 1473_quirofano_mesa_sin_pisarse.sql.
  ('mesa adelantar', null, format(ade, 'true', '{"adelantada": false}'), pg_temp.pon(me, 'cx2', 0, mat, 1),
    format(ade, 'false', '{"adelantada": true}'), format(ade, 'true', '{"adelantada": false}'), 'adelantada false|Beto', 'ana', 'adelantada false|Beto');
end $$;
grant select on casos to authenticated;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  c record;
  encendido boolean;
  q text;
  r jsonb;
  n bigint;
  de text;
begin
  for c in select * from casos loop
    foreach encendido in array array[true, false] loop
      de := c.n || case when encendido then '' else ' · apagado' end;
      begin
        perform pg_temp.soy('ana');
        perform pg_temp.interruptor(encendido);
        if c.antes is not null then
          perform pg_temp.haz('ana', c.antes);
        end if;
        perform pg_temp.soy(c.quien);
        q := pg_temp.con(c.guarda, quote_literal(pg_temp.k('repetir')));
        n := pg_temp.escrito();
        r := pg_temp.contesta(q);
        assert pg_temp.escrito() > n, de || ': la primera vez guarda';
        n := pg_temp.escrito();
        assert pg_temp.contesta(q) @> (r - '{programaciones,version,avisos}'::text[] - case when c.n like '%sin lo visto%' then '{antes,quedo,cambio,protegido}' else '{}' end::text[]) and pg_temp.escrito() = n, de || ': contesta lo mismo sin escribir: ' || pg_temp.contesta(q) || ' · ' || r;
        perform pg_temp.haz('beto', c.otro);
        perform pg_temp.soy(c.quien);
        n := pg_temp.escrito();
        assert pg_temp.choca(q) = 'guardó' and pg_temp.escrito() = n, de || ': otro dato no choca: ' || pg_temp.choca(q);
        perform pg_temp.soy('carla');
        assert pg_temp.falla(q) ->> 'codigo' = 'P0002' and pg_temp.escrito() = n, de || ': la vecina no la encuentra: ' || pg_temp.choca(q);
        perform pg_temp.haz('beto', c.mismo);
        perform pg_temp.soy(c.quien);
        n := pg_temp.escrito();
        assert pg_temp.choca(q) like case when encendido then c.choque else coalesce(c.apagado, 'PT409|conflicto_version') end, de || ': choca: ' || pg_temp.choca(q);
        assert pg_temp.escrito() = n, de || ': no escribe';
        perform pg_temp.haz('beto', c.regresa);
        perform pg_temp.soy(c.quien);
        n := pg_temp.escrito();
        assert pg_temp.choca(q) = 'guardó' and pg_temp.escrito() = n, de || ': el mismo valor no choca: ' || pg_temp.choca(q);
        raise exception 'otro caso' using errcode = 'QX000';
      exception when sqlstate 'QX000' then
        null;
      end;
    end loop;
  end loop;
end $$;
reset role;

rollback;
