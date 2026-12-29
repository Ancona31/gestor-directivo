-- 1577 · Una cirugía recién programada para hoy se puede deshacer, con dos hospitales (lib/quirofano_dos_personas.sql). Ana es
-- jefa de Ortopedia y modera; Beto, su suplente; Carla, la vecina. En «Mi servicio» y en la mesa: solo quien la acaba de
-- programar, con «Deshacer», si nadie la movió y en menos de 30 segundos. Lo demás de hoy sigue igual. Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-' || h || l), pg_temp.k('u' || h), pg_temp.k('s' || h),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('u' || h) and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from unnest(array['a', 'b']) h cross join lateral (select app.lunes_de(app.hoy_de_la_unidad(pg_temp.k('u' || h))) + 7 * g from generate_series(0, 6) g) y (l);
insert into t select 'x' || n, pg_temp.externa('a', n, '47.09', 'De prueba') from generate_series(1, 2) n;
insert into t values ('v1', pg_temp.externa('b', 1, '47.09', 'De prueba'));

-- La programa quien está dentro («ms»: en su sala; «mesa»: en la de la colegiada) y queda para hoy, hace unos segundos.
create function pg_temp.pon(c text, donde text, hace interval default '3 seconds', dias integer default 0, h text default 'a') returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  if donde = 'ms' then
    r := app.fn_ms_programar('cirugia', pg_temp.t(c), pg_temp.t('propia-' || h), pg_temp.dia('u' || h), 'matutino', 1::smallint, p_festivo_ok => true);
  else
    r := app.fn_mesa_apartar('cirugia', pg_temp.t(c), pg_temp.t('sala-' || h), pg_temp.dia('u' || h), 'matutino', 1::smallint);
  end if;
  perform pg_temp.para_hoy((r ->> 'programacion_id')::uuid, hace, dias);
  return r;
end $$;
create function pg_temp.para_hoy(p uuid, hace interval, dias integer) returns void language plpgsql security definer as $$
begin
  set constraints all immediate;
  perform set_config('app.mesa_escribe', '1', true);
  alter table public.programaciones_quirofano disable trigger user;
  update public.programaciones_quirofano x set fecha = d.f, inicio = x.inicio - (x.fecha - d.f) * interval '1 day', fin = x.fin - (x.fecha - d.f) * interval '1 day',
         creado_en = clock_timestamp() - hace, colocada_en = clock_timestamp() - hace
    from (select app.hoy_de_la_unidad(y.unidad_id) + dias as f from public.programaciones_quirofano y where y.id = p) d where x.id = p;
  update public.programaciones_quirofano set colocada_en = creado_en where id = p;
  alter table public.programaciones_quirofano enable trigger user;
  perform set_config('app.mesa_escribe', '', true);
end $$;
create function pg_temp.movida(p uuid) returns void language plpgsql security definer as $$
begin
  alter table public.programaciones_quirofano disable trigger user;
  update public.programaciones_quirofano set colocada_en = creado_en + interval '1 second' where id = p;
  alter table public.programaciones_quirofano enable trigger user;
end $$;
-- La quita. Sin «deshacer», es «A la cola» de siempre.
create function pg_temp.quita(donde text, r jsonb, deshacer jsonb default '{"lugar": null}') returns text language sql as $$
  select format('select app.%s(%L, null, null, null, %L)', case donde when 'ms' then 'fn_ms_desprogramar' else 'fn_mesa_liberar' end,
                r ->> 'programacion_id', deshacer) $$;
create function pg_temp.pista(q text) returns text language sql as $$ select coalesce(f ->> 'pista', f ->> 'codigo') from pg_temp.falla(q) f $$;
create function pg_temp.como(c text) returns text language sql security definer as $$
  select x.estado || ' ' || (select count(*) from public.programaciones_quirofano p where p.cirugia_id = x.id and p.liberada_en is null)
    from public.cirugias x where x.id = pg_temp.t(c) $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare d text; r jsonb; v jsonb;
begin
  foreach d in array array['ms', 'mesa'] loop
    perform pg_temp.soy('carla');
    if d = 'ms' then v := pg_temp.pon('v1', d, h => 'b'); end if;
    perform pg_temp.soy('ana');
    r := pg_temp.pon('x1', d);
    -- «A la cola» en una de hoy sigue sin poderse; el «Deshacer» de otra persona, tampoco.
    assert pg_temp.pista(pg_temp.quita(d, r, null)) = 'hoy', d || ' sin deshacer';
    perform pg_temp.soy('beto');
    assert pg_temp.pista(pg_temp.quita(d, r)) = 'hoy', d || ' de otra persona';
    perform pg_temp.soy('carla');
    assert pg_temp.falla(pg_temp.quita(d, r)) ->> 'codigo' = 'P0002', d || ' la vecina ' || pg_temp.falla(pg_temp.quita(d, r))::text;
    assert pg_temp.como('x1') = 'programada 1';
    -- Quien la acaba de programar, sí: vuelve a la cola.
    perform pg_temp.soy('ana');
    execute pg_temp.quita(d, r);
    assert pg_temp.como('x1') = 'en_cola 0', d || ' ' || pg_temp.como('x1');
    -- Pasados 30 segundos, o si ya la cambiaron de lugar, no.
    r := pg_temp.pon('x1', d, '31 seconds');
    assert pg_temp.pista(pg_temp.quita(d, r)) = 'hoy', d || ' tarde';
    perform pg_temp.para_hoy((r ->> 'programacion_id')::uuid, '3 seconds', 0);
    perform pg_temp.movida((r ->> 'programacion_id')::uuid);
    assert pg_temp.pista(pg_temp.quita(d, r)) = 'hoy', d || ' movida';
    -- De mañana en adelante, como siempre: sin prisa y también «A la cola».
    perform pg_temp.para_hoy((r ->> 'programacion_id')::uuid, '1 hour', 1);
    execute pg_temp.quita(d, r, null);
    assert pg_temp.como('x1') = 'en_cola 0', d;
    -- La de la vecina no se movió.
    assert pg_temp.como('v1') = 'programada 1';
  end loop;
  perform pg_temp.soy('carla');
  execute pg_temp.quita('ms', v);
  assert pg_temp.como('v1') = 'en_cola 0';
end $$;
rollback;
