-- 1511 · La copia de la colegiada contesta lo mismo en la primera llamada que en las siguientes de la misma conexión (desde la sexta,
-- Postgres cambia de plan). Con dos hospitales (lib/quirofano_dos_personas.sql). Todo ficticio.
begin;
\ir lib/sin_pantalla.sql
\ir lib/quirofano_dos_personas.sql

-- Una copia de 40 cirugías en cada hospital: la mitad en su turno y la otra mitad fuera de turno.
create function pg_temp.pr(h text, i integer) returns uuid language sql immutable as $$ select pg_temp.k('pr-' || h || i) $$;
create function pg_temp.sembrar(h text, cuantas integer) returns void language plpgsql security definer as $$
declare
  u uuid := pg_temp.k('u' || h);
  s uuid := pg_temp.k('s' || h);
  sh uuid := (select x.id from public.servicios_hospital x where x.unidad_id = u and x.servicio_argus_id = s);
  corta jsonb;
begin
  set local session_replication_role = replica;
  insert into public.programaciones_quirofano (id, unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
                                               cirugia_id, estado, espacio, origen, colocada_en, colocada_por)
    select pg_temp.pr(h, i), u, s, sh, pg_temp.t('sala-' || h), pg_temp.dia('u' || h) + 100 + i, 'matutino', now() + i * interval '1 day',
           now() + i * interval '1 day' + interval '1 hour', gen_random_uuid(), 'propuesta', 1, 'apartado', now(),
           pg_temp.k(case h when 'a' then 'p-ana' else 'p-carla' end)
      from generate_series(1, cuantas) i;
  select jsonb_agg(jsonb_build_object('programacionId', pg_temp.pr(h, i), 'servicioHospitalId', sh, 'paciente', null) order by i) into corta
    from generate_series(1, cuantas) i;
  insert into public.colegiadas_guardadas (unidad_id, servicio_id, ciclo_id, desde, hasta, zona_horaria, programado_para, tomado_en,
                                           cirugias, contenido, completas)
    values (u, s, pg_temp.k('ciclo-' || h), current_date - 7, current_date - 1, 'America/Tijuana', now(), now(), cuantas,
      jsonb_build_object('lectura', jsonb_build_object(
        'turnos', jsonb_build_array(jsonb_build_object('espacios', (select jsonb_agg(jsonb_build_object('n', o, 'cirugia', x) order by o)
          from jsonb_array_elements(corta) with ordinality y (x, o) where o <= cuantas / 2))),
        'fueraDeTurno', (select jsonb_agg(x order by o) from jsonb_array_elements(corta) with ordinality y (x, o) where o > cuantas / 2))),
      (select jsonb_object_agg(pg_temp.pr(h, i), jsonb_build_object('programacionId', pg_temp.pr(h, i), 'servicioHospitalId', sh,
                'paciente', 'Ficticio ' || h || i, 'notas', (select string_agg(md5(i || '-' || z), '') from generate_series(1, 20) z)))
         from generate_series(1, cuantas) i));
  set local session_replication_role = origin;
end $$;
select pg_temp.sembrar(h, 40) from unnest(array['a', 'b']) h;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  r jsonb;
  primera jsonb;
  n integer;
begin
  perform pg_temp.soy('ana');
  for vez in 1..8 loop
    r := app.colegiada_guardada(pg_temp.k('ciclo-a'));
    primera := coalesce(primera, r);
    assert r = primera, 'la llamada ' || vez || ' contesta otra cosa';
  end loop;
  select count(*) into n from jsonb_path_query(r, '$.lectura.turnos[*].espacios[*].cirugia.paciente') with ordinality x (p, o)
   where p = to_jsonb('Ficticio a' || o);
  assert n = 20, 'en su turno, cada una con su paciente: ' || n;
  select count(*) into n from jsonb_path_query(r, '$.lectura.fueraDeTurno[*].paciente') with ordinality x (p, o)
   where p = to_jsonb('Ficticio a' || (o + 20));
  assert n = 20, 'fuera de turno, igual: ' || n;
  -- La vecina abre la suya y no la de A.
  assert app.colegiada_guardada(pg_temp.k('ciclo-b')) is null;
  perform pg_temp.soy('carla');
  assert app.colegiada_guardada(pg_temp.k('ciclo-a')) is null;
  assert app.colegiada_guardada(pg_temp.k('ciclo-b')) #>> '{lectura,fueraDeTurno,0,paciente}' = 'Ficticio b21';
end $$;
reset role;
rollback;
